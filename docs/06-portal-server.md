# 06 — Portal Server (Let's Wi-Fi / Eduroam / SimpleSAML / Keycloak)

**IP:** 10.0.70.21/24  
**Gateway:** 10.0.70.1

---

## Step 1: สร้าง VM

```bash
pvesh create /nodes/pve-node-01/qemu \
  --vmid 600 --name Portal-Server \
  --memory 4096 --cores 4 \
  --net0 virtio,bridge=vmbr70 \
  --scsi0 local-lvm:100 \
  --ide2 local:iso/ubuntu-22.04-server.iso,media=cdrom
```

## Step 2: Network + Base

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

apt update && apt install -y nginx php8.1 php8.1-fpm php8.1-curl php8.1-xml \
  php8.1-mbstring php8.1-ldap php8.1-pgsql composer git curl wget
```

## Step 3: ติดตั้ง SimpleSAMLphp

```bash
cd /var/www
composer create-project simplesamlphp/simplesamlphp simplesamlphp

# /var/www/simplesamlphp/config/config.php
cat > /var/www/simplesamlphp/config/config.php << 'PHPEOF'
<?php
$config = [
    'baseurlpath' => 'https://wifi.nuol.edu.la/simplesaml/',   // ❗ เปลี่ยน
    'certdir' => 'cert/',
    'loggingdir' => '/var/log/simplesamlphp/',
    'tempdir' => '/tmp/simplesaml',

    'auth.adminpassword' => 'SIMPLESAML_ADMIN_PASS',            // ❗ เปลี่ยน
    'secretsalt' => 'SIMPLESAML_SECRET_SALT_RANDOM',            // ❗ random string

    'technicalcontact_name' => 'NUOL IT Admin',
    'technicalcontact_email' => 'it@nuol.edu.la',               // ❗ เปลี่ยน
    'timezone' => 'Asia/Vientiane',
    'language.default' => 'en',

    'enable.saml20-idp' => true,
    'enable.adfs-idp' => false,

    'store.type' => 'sql',
    'store.sql.dsn' => 'pgsql:host=10.0.20.41;port=5432;dbname=nuol_db', // ❗ NUOL-db
    'store.sql.username' => 'nuol_user',                        // ❗ เปลี่ยน
    'store.sql.password' => 'NUOL_DB_PASS',                     // ❗ เปลี่ยน
    'store.sql.prefix' => 'simplesaml',
];
PHPEOF
```

## Step 4: ตั้งค่า SAML SP → Keycloak (IdP)

```bash
# /var/www/simplesamlphp/config/authsources.php
cat > /var/www/simplesamlphp/config/authsources.php << 'PHPEOF'
<?php
$config = [
    'default-sp' => [
        'saml:SP',
        'entityID' => 'https://wifi.nuol.edu.la/simplesaml/module.php/saml/sp/metadata.php/default-sp',  // ❗
        'idp' => 'https://keycloak.nuol.edu.la/realms/nuol',     // ❗ Keycloak realm
        'privatekey' => 'saml.pem',
        'certificate' => 'saml.crt',
        'sign.logout' => true,
        'redirect.sign' => true,
        'authproc' => [
            10 => ['class' => 'core:AttributeMap', 'urn2name'],
        ],
    ],
];
PHPEOF
```

## Step 5: ติดตั้ง Keycloak (บน K8s)

```bash
# Helm chart สำหรับ Keycloak
helm repo add bitnami https://charts.bitnami.com/bitnami

helm install keycloak bitnami/keycloak \
  --namespace keycloak --create-namespace \
  --set auth.adminUser=admin \
  --set auth.adminPassword=KEYCLOAK_ADMIN_PASS \          # ❗ เปลี่ยน
  --set postgresql.enabled=false \
  --set externalDatabase.host=10.0.20.43 \                # ❗ keycloak-db
  --set externalDatabase.user=keycloak \
  --set externalDatabase.password=KEYCLOAK_DB_PASS \      # ❗ เปลี่ยน
  --set externalDatabase.database=keycloak \
  --set ingress.enabled=true \
  --set ingress.hostname=keycloak.nuol.edu.la \           # ❗ เปลี่ยน
  --set ingress.annotations."cert-manager\.io/cluster-issuer"=letsencrypt-prod \
  --set ingress.tls=true

# รอ Keycloak พร้อม
kubectl wait --namespace keycloak --for=condition=ready pod -l app.kubernetes.io/name=keycloak --timeout=300s
```

## Step 6: สร้าง Keycloak Realm สำหรับ NUOL

```bash
# ใช้ kcadm.sh (หรือทำผ่าน Web UI)
kubectl exec -n keycloak deploy/keycloak -- /opt/keycloak/bin/kcadm.sh \
  config credentials \
  --server http://localhost:8080 \
  --realm master \
  --user admin \
  --password KEYCLOAK_ADMIN_PASS                           # ❗ เปลี่ยน

# สร้าง realm nuol
kubectl exec -n keycloak deploy/keycloak -- /opt/keycloak/bin/kcadm.sh \
  create realms \
  -s realm=nuol \
  -s displayName="National University of Laos" \
  -s enabled=true \
  -s sslRequired=external \
  -s registrationAllowed=false \
  -s loginWithEmailAllowed=true \
  -s duplicateEmailsAllowed=false \
  -s resetPasswordAllowed=true \
  -s editUsernameAllowed=false \
  -s bruteForceProtected=true

# สร้าง SAML Client สำหรับ SimpleSAMLphp
kubectl exec -n keycloak deploy/keycloak -- /opt/keycloak/bin/kcadm.sh \
  create clients -r nuol \
  -s clientId=https://wifi.nuol.edu.la/simplesaml/module.php/saml/sp/metadata.php/default-sp \  # ❗
  -s protocol=saml \
  -s enabled=true \
  -s "redirectUris=[\"https://wifi.nuol.edu.la/*\"]" \   # ❗
  -s 'attributes={"saml.authn.statement":"true","saml.server.signature":"true"}'
```

## Step 7: ติดตั้ง geteduroam / Let's Wi-Fi

```bash
# Let's Wi-Fi profile generator
cd /var/www
git clone https://github.com/GEANT/CAT.git lets-wifi
cd lets-wifi
composer install

# /var/www/lets-wifi/config/config.php
cat > config/config.php << 'PHPEOF'
<?php
define('CONFIG', [
    'DB' => [
        'host' => '10.0.20.41',                 // ❗ NUOL-db
        'user' => 'nuol_user',                  // ❗ เปลี่ยน
        'pass' => 'NUOL_DB_PASS',               // ❗ เปลี่ยน
        'name' => 'nuol_db',
    ],
    'INST_UNIQUE_ID' => 'nuol.edu.la',          // ❗ เปลี่ยน
    'CONSORTIUM' => 'eduroam',
    'RADIUS_PRIMARY' => '10.0.71.20',           // HA-Radius-VIP
    'RADIUS_PORT' => 1812,
    'RADIUS_SECRET' => 'RADIUS_AP_SECRET',      // ❗ ตรงกับ FreeRADIUS clients.conf
    'SUPPORT_EMAIL' => 'wifi@nuol.edu.la',      // ❗ เปลี่ยน
    'SUPPORT_PHONE' => '+856-21-xxxxxx',        // ❗ เปลี่ยน
]);
PHPEOF
```

## Step 8: NGINX Config

```bash
cat > /etc/nginx/sites-available/portal << 'EOF'
server {
    listen 80;
    server_name wifi.nuol.edu.la;                         # ❗ เปลี่ยน
    return 301 https://$host$request_uri;
}

server {
    listen 443 ssl http2;
    server_name wifi.nuol.edu.la;                         # ❗ เปลี่ยน

    ssl_certificate     /etc/letsencrypt/live/nuol.edu.la/fullchain.pem;  # ❗
    ssl_certificate_key /etc/letsencrypt/live/nuol.edu.la/privkey.pem;   # ❗
    ssl_protocols       TLSv1.2 TLSv1.3;

    root /var/www/lets-wifi/web;
    index index.php;

    # SimpleSAMLphp
    location /simplesaml {
        alias /var/www/simplesamlphp/public;
        location ~ \.php$ {
            fastcgi_pass unix:/run/php/php8.1-fpm.sock;
            include fastcgi_params;
            fastcgi_param SCRIPT_FILENAME $request_filename;
        }
    }

    location / {
        try_files $uri $uri/ /index.php?$query_string;
    }

    location ~ \.php$ {
        fastcgi_pass unix:/run/php/php8.1-fpm.sock;
        include fastcgi_params;
        fastcgi_param SCRIPT_FILENAME $document_root$fastcgi_script_name;
    }
}
EOF

ln -sf /etc/nginx/sites-available/portal /etc/nginx/sites-enabled/
nginx -t && systemctl reload nginx
```

## ✅ ตรวจสอบ

```bash
# ทดสอบ SimpleSAML
curl -k https://wifi.nuol.edu.la/simplesaml/

# ทดสอบ SAML login
curl -k https://wifi.nuol.edu.la/simplesaml/module.php/core/loginuserpass.php

# ดู Keycloak
kubectl logs -n keycloak deploy/keycloak | grep -i error
```

## ❗ ค่าที่ต้องเปลี่ยน

| ที่ | ค่า | หมายเหตุ |
|----|-----|---------|
| `config.php` (SimpleSAML) | `SIMPLESAML_ADMIN_PASS` | admin password |
| `config.php` (SimpleSAML) | `SIMPLESAML_SECRET_SALT_RANDOM` | random 32+ chars |
| `config.php` (SimpleSAML) | Keycloak IdP URL | ตรงกับ URL จริง |
| Keycloak | `KEYCLOAK_ADMIN_PASS` | admin password |
| Keycloak | `KEYCLOAK_DB_PASS` | ตรงกับ keycloak-db |
| `config.php` (CAT) | `RADIUS_AP_SECRET` | ตรงกับ FreeRADIUS |
| NGINX | cert paths | ตรงกับ Let's Encrypt |
