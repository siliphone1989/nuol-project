# 06 — Portal Server (SimpleSAMLphp + Let's Wi-Fi CAT + Keycloak on K8s)

| | Portal-Server | Keycloak |
|-|---------------|---------|
| IP | 10.0.70.21/24 | K8s (VLAN 21) |
| Role | SimpleSAML SP + Let's Wi-Fi CAT | SAML IdP |
| ต้องมีก่อน | NUOL-db พร้อม (docs/02), K8s + cert-manager พร้อม (docs/04) | |

---

## ⚙️ กำหนดค่าก่อนเริ่ม

> 📍 **รันบน: `Portal-Server` (10.0.70.21)**

```bash
source /root/db-secrets.env     # คัดลอกมาจาก bastion (docs/02)
source /root/radius-vars.env    # คัดลอกมาจาก radius1 (docs/03)

cat > /root/portal-vars.env << EOF
DOMAIN="nuol.edu.la"
PORTAL_IP="10.0.70.21"
NUOL_DB_HOST="10.0.20.41"
NUOL_DB_USER="nuol_user"
NUOL_DB_PASS="${NUOL_DB_PASS}"
KEYCLOAK_DB_HOST="10.0.20.43"
RADIUS_VIP="10.0.71.20"
RADIUS_AP_SECRET="${RADIUS_AP_SECRET}"
SAML_ADMIN_PASS="$(openssl rand -base64 20)"
SAML_SECRET_SALT="$(openssl rand -hex 32)"
KEYCLOAK_ADMIN_PASS="$(openssl rand -base64 20)"
KEYCLOAK_DB_PASS="${KEYCLOAK_DB_PASS}"
EOF
chmod 600 /root/portal-vars.env
cat /root/portal-vars.env

echo "→ Copy /root/portal-vars.env ไป k8s-cp1 ด้วย (ใช้ใน Step 5)"
```

---

## Step 1: สร้าง VM

> 📍 **รันบน: Proxmox node** (pve-node-01)

```bash
pvesh create /nodes/pve-node-01/qemu \
  --vmid 600 --name Portal-Server \
  --memory 4096 --cores 4 \
  --net0 virtio,bridge=vmbr70 \
  --scsi0 local-lvm:100 \
  --ide2 local:iso/ubuntu-22.04-server.iso,media=cdrom \
  --boot order=ide2
```

---

## Step 2: Network + Base

> 📍 **รันบน: `Portal-Server` (10.0.70.21)**

```bash
cat > /etc/netplan/00-installer-config.yaml << 'EOF'
network:
  version: 2
  ethernets:
    ens18:
      addresses:
        - 10.0.70.21/24
      routes:
        - to: default
          via: 10.0.70.1
      nameservers:
        addresses: [10.0.21.53, 10.0.21.54]
EOF
netplan apply
hostnamectl set-hostname Portal-Server

apt update && apt install -y \
  nginx php8.1 php8.1-fpm php8.1-curl php8.1-xml \
  php8.1-mbstring php8.1-ldap php8.1-pgsql composer git curl wget certbot \
  python3-certbot-nginx
echo "✅ Base packages installed"
```

---

## Step 3: TLS Certificate

> 📍 **รันบน: `Portal-Server` (10.0.70.21)**

```bash
source /root/portal-vars.env

# ต้องมี DNS A record wifi.${DOMAIN} → ${PORTAL_IP} แล้ว (docs/01 Step 5)
certbot --nginx \
  -d "wifi.${DOMAIN}" \
  --email "it@${DOMAIN}" \
  --agree-tos \
  --non-interactive

echo "✅ TLS cert: /etc/letsencrypt/live/wifi.${DOMAIN}/"
```

---

## Step 4: ติดตั้ง SimpleSAMLphp

> 📍 **รันบน: `Portal-Server` (10.0.70.21)**

```bash
source /root/portal-vars.env

cd /var/www
composer create-project simplesamlphp/simplesamlphp simplesamlphp --no-interaction
cd simplesamlphp

# สร้าง SAML certificate
mkdir -p cert
openssl req -newkey rsa:2048 -new -x509 -days 3652 -nodes \
  -out cert/saml.crt -keyout cert/saml.pem \
  -subj "/C=LA/ST=Vientiane/O=NUOL/CN=wifi.${DOMAIN}"
chown -R www-data:www-data /var/www/simplesamlphp/cert

# config.php
cat > /var/www/simplesamlphp/config/config.php << EOF
<?php
\$config = [
    'baseurlpath' => 'https://wifi.${DOMAIN}/simplesaml/',
    'certdir' => 'cert/',
    'loggingdir' => '/var/log/simplesamlphp/',
    'tempdir' => '/tmp/simplesaml',

    'auth.adminpassword' => '${SAML_ADMIN_PASS}',
    'secretsalt' => '${SAML_SECRET_SALT}',

    'technicalcontact_name' => 'NUOL IT Admin',
    'technicalcontact_email' => 'it@${DOMAIN}',
    'timezone' => 'Asia/Vientiane',
    'language.default' => 'en',

    'enable.saml20-idp' => true,

    'store.type' => 'sql',
    'store.sql.dsn' => 'pgsql:host=${NUOL_DB_HOST};port=5432;dbname=nuol_db',
    'store.sql.username' => '${NUOL_DB_USER}',
    'store.sql.password' => '${NUOL_DB_PASS}',
    'store.sql.prefix' => 'simplesaml',
];
EOF

# authsources.php — SP ชี้ไปที่ Keycloak IdP
cat > /var/www/simplesamlphp/config/authsources.php << EOF
<?php
\$config = [
    'default-sp' => [
        'saml:SP',
        'entityID' => 'https://wifi.${DOMAIN}/simplesaml/module.php/saml/sp/metadata.php/default-sp',
        'idp' => 'https://keycloak.${DOMAIN}/realms/nuol',
        'privatekey' => 'saml.pem',
        'certificate' => 'saml.crt',
        'sign.logout' => true,
        'redirect.sign' => true,
        'authproc' => [
            10 => ['class' => 'core:AttributeMap', 'urn2name'],
        ],
    ],
];
EOF

mkdir -p /var/log/simplesamlphp /tmp/simplesaml
chown www-data:www-data /var/log/simplesamlphp /tmp/simplesaml

echo "✅ SimpleSAMLphp configured"
```

---

## Step 5: ติดตั้ง Let's Wi-Fi CAT

> 📍 **รันบน: `Portal-Server` (10.0.70.21)**

```bash
source /root/portal-vars.env

cd /var/www
git clone https://github.com/GEANT/CAT.git lets-wifi
cd lets-wifi
composer install --no-dev --no-interaction

cat > config/config.php << EOF
<?php
define('CONFIG', [
    'DB' => [
        'host' => '${NUOL_DB_HOST}',
        'user' => '${NUOL_DB_USER}',
        'pass' => '${NUOL_DB_PASS}',
        'name' => 'nuol_db',
    ],
    'INST_UNIQUE_ID' => '${DOMAIN}',
    'CONSORTIUM' => 'eduroam',
    'RADIUS_PRIMARY' => '${RADIUS_VIP}',
    'RADIUS_PORT' => 1812,
    'RADIUS_SECRET' => '${RADIUS_AP_SECRET}',
    'SUPPORT_EMAIL' => 'wifi@${DOMAIN}',
    'SUPPORT_PHONE' => '+856-21-770084',
]);
EOF

chown -R www-data:www-data /var/www/lets-wifi
echo "✅ Let's Wi-Fi CAT configured"
```

---

## Step 6: NGINX Config

> 📍 **รันบน: `Portal-Server` (10.0.70.21)**

```bash
source /root/portal-vars.env

cat > /etc/nginx/sites-available/portal << EOF
server {
    listen 80;
    server_name wifi.${DOMAIN};
    return 301 https://\$host\$request_uri;
}

server {
    listen 443 ssl http2;
    server_name wifi.${DOMAIN};

    ssl_certificate     /etc/letsencrypt/live/wifi.${DOMAIN}/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/wifi.${DOMAIN}/privkey.pem;
    ssl_protocols       TLSv1.2 TLSv1.3;
    ssl_ciphers         ECDHE-ECDSA-AES128-GCM-SHA256:ECDHE-RSA-AES128-GCM-SHA256:ECDHE-ECDSA-AES256-GCM-SHA384:ECDHE-RSA-AES256-GCM-SHA384;

    root /var/www/lets-wifi/web;
    index index.php;

    location /simplesaml {
        alias /var/www/simplesamlphp/public;
        location ~ \.php\$ {
            fastcgi_pass unix:/run/php/php8.1-fpm.sock;
            include fastcgi_params;
            fastcgi_param SCRIPT_FILENAME \$request_filename;
        }
    }

    location / {
        try_files \$uri \$uri/ /index.php?\$query_string;
    }

    location ~ \.php\$ {
        fastcgi_pass unix:/run/php/php8.1-fpm.sock;
        include fastcgi_params;
        fastcgi_param SCRIPT_FILENAME \$document_root\$fastcgi_script_name;
    }
}
EOF

rm -f /etc/nginx/sites-enabled/default
ln -sf /etc/nginx/sites-available/portal /etc/nginx/sites-enabled/
nginx -t && systemctl enable --now nginx php8.1-fpm
systemctl reload nginx
echo "✅ NGINX configured for wifi.${DOMAIN}"
```

---

## Step 7: Firewall

> 📍 **รันบน: `Portal-Server` (10.0.70.21)**

```bash
ufw allow 80/tcp   comment "HTTP"
ufw allow 443/tcp  comment "HTTPS"
ufw allow from 10.0.0.0/8 to any comment "Internal"
ufw --force enable
ufw status
```

---

## Step 8: ติดตั้ง Keycloak บน K8s

> 📍 **รันบน: `k8s-cp1` (10.0.21.11)**

```bash
source /root/portal-vars.env

helm repo add bitnami https://charts.bitnami.com/bitnami
helm repo update

helm install keycloak bitnami/keycloak \
  --namespace keycloak --create-namespace \
  --set auth.adminUser=admin \
  --set auth.adminPassword="${KEYCLOAK_ADMIN_PASS}" \
  --set postgresql.enabled=false \
  --set externalDatabase.host="${KEYCLOAK_DB_HOST}" \
  --set externalDatabase.port=5432 \
  --set externalDatabase.user=keycloak \
  --set externalDatabase.password="${KEYCLOAK_DB_PASS}" \
  --set externalDatabase.database=keycloak \
  --set ingress.enabled=true \
  --set ingress.hostname="keycloak.${DOMAIN}" \
  --set ingress.annotations."cert-manager\.io/cluster-issuer"=letsencrypt-prod \
  --set ingress.tls=true \
  --set ingress.ingressClassName=nginx

echo "→ รอ Keycloak ready (2-5 นาที)..."
kubectl wait --namespace keycloak \
  --for=condition=ready pod \
  -l app.kubernetes.io/name=keycloak \
  --timeout=300s

echo "✅ Keycloak พร้อมที่ https://keycloak.${DOMAIN}"
```

---

## Step 9: สร้าง Keycloak Realm + SAML Client

> 📍 **รันบน: `k8s-cp1` (10.0.21.11)**

```bash
source /root/portal-vars.env

KC_POD=$(kubectl get pod -n keycloak -l app.kubernetes.io/name=keycloak \
  -o jsonpath='{.items[0].metadata.name}')

# Login
kubectl exec -n keycloak ${KC_POD} -- \
  /opt/keycloak/bin/kcadm.sh config credentials \
  --server http://localhost:8080 \
  --realm master \
  --user admin \
  --password "${KEYCLOAK_ADMIN_PASS}"

# สร้าง realm nuol
kubectl exec -n keycloak ${KC_POD} -- \
  /opt/keycloak/bin/kcadm.sh create realms \
  -s realm=nuol \
  -s displayName="National University of Laos" \
  -s enabled=true \
  -s sslRequired=external \
  -s registrationAllowed=false \
  -s loginWithEmailAllowed=true \
  -s bruteForceProtected=true

# สร้าง SAML Client สำหรับ SimpleSAMLphp
kubectl exec -n keycloak ${KC_POD} -- \
  /opt/keycloak/bin/kcadm.sh create clients -r nuol \
  -s "clientId=https://wifi.${DOMAIN}/simplesaml/module.php/saml/sp/metadata.php/default-sp" \
  -s protocol=saml \
  -s enabled=true \
  -s "redirectUris=[\"https://wifi.${DOMAIN}/*\"]" \
  -s 'attributes={"saml.authn.statement":"true","saml.server.signature":"true"}'

echo "✅ Keycloak realm nuol + SAML client สร้างแล้ว"
```

---

## ✅ ตรวจสอบ

> 📍 **รันบน: `Portal-Server` (10.0.70.21)**

```bash
source /root/portal-vars.env

# NGINX
nginx -t && echo "✅ NGINX config OK"

# SimpleSAML endpoint
curl -sk "https://wifi.${DOMAIN}/simplesaml/" -o /dev/null \
  -w "SimpleSAML HTTP %{http_code}\n"
# ต้องได้ 200

# HTTPS cert
echo | openssl s_client -connect "wifi.${DOMAIN}:443" 2>/dev/null \
  | openssl x509 -noout -dates
```

> 📍 **รันบน: `k8s-cp1` (10.0.21.11)**

```bash
# Keycloak
kubectl get pods -n keycloak
curl -sk "https://keycloak.${DOMAIN}/realms/nuol" -o /dev/null \
  -w "Keycloak realm HTTP %{http_code}\n"
# ต้องได้ 200

# ดู NGINX error log
kubectl logs -n keycloak deploy/keycloak | tail -20
```

---

## ❗ สรุปค่าที่ต้องบันทึก

| ค่า | ที่อยู่ | หมายเหตุ |
|-----|---------|---------|
| `SAML_ADMIN_PASS` | `/root/portal-vars.env` | SimpleSAML admin login |
| `SAML_SECRET_SALT` | `/root/portal-vars.env` | ห้ามเปลี่ยนหลัง deploy |
| `KEYCLOAK_ADMIN_PASS` | `/root/portal-vars.env` | Keycloak admin |
| SP entityID | `config/authsources.php` | ต้องตรงกับ Keycloak client |
