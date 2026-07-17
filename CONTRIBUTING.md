# Contributing to OHEIF-LAOS

Thank you for helping build open infrastructure for higher education in Laos.
Contributions of every kind are welcome: installation guide fixes, control
panel features, translations, and reports from real deployments.

## Ways to contribute

- **Deployment feedback** — you followed the guides at your institution and
  something was wrong, unclear, or missing. Open an issue with the guide
  number (e.g. `docs/03`), the step, and what happened.
- **Guide improvements** — corrections, hardening, version bumps. Keep the
  established guide format (see below).
- **Control panel** — bug fixes and features for the Next.js app in `src/`.
- **Translations** — Lao-language versions of guides are a roadmap priority.
- **Adoption reports** — if your institution deploys OHEIF-LAOS, tell us!
  Reference deployments make the framework better for everyone.

## Guide format rules

All installation guides in `docs/01`–`08` follow the same conventions —
keep them when editing:

1. A **`⚙️ กำหนดค่าก่อนเริ่ม`** block first, generating `/root/xxx-vars.env`
   with random secrets (`openssl rand …`), `chmod 600`.
2. Every code block labeled **`📍 รันบน: <VM name> (<IP>)`**.
3. Every step ends with a **`✅ echo`** confirmation.
4. A final **`✅ ตรวจสอบ`** verification section.
5. A closing **`❗ สรุปค่าที่ต้องบันทึก`** list of secrets to record.

Never commit real passwords, keys, or institution-specific secrets —
guides must only ever generate secrets at install time.

## Control panel development

```bash
cp .env.example .env
npm install
npm run dev
npm run lint     # must pass before you open a PR
```

> **Note:** this project pins a Next.js version with breaking changes.
> Read the relevant guide in `node_modules/next/dist/docs/` before writing
> code (see `AGENTS.md`).

## Pull requests

- Branch from the default branch; one topic per PR.
- Write clear commit messages describing *why*, not just *what*.
- For infrastructure guide changes, state whether you verified the steps on
  a real or lab deployment.

## License

By contributing you agree that your contributions are licensed under the
[Apache License 2.0](LICENSE).
