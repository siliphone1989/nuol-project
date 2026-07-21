# Contributing to OHEIF-LAOS

Thank you for helping build open infrastructure for higher education in Laos.
Contributions of every kind are welcome: installation guide fixes, control
panel features, translations, and reports from real deployments.

## Ways to contribute

- **Deployment feedback** — you followed the roadmap at your institution and
  something was wrong, unclear, or missing. Open an issue with the phase
  number (e.g. `phase-03`), the step, and what happened.
- **Guide improvements** — corrections, hardening, version bumps. Keep the
  established guide format (see below).
- **Control panel** — bug fixes and features for the Next.js app in `src/`.
- **Translations** — Lao-language versions of guides are a roadmap priority.
- **Adoption reports** — if your institution deploys OHEIF-LAOS, tell us!
  Reference deployments make the framework better for everyone.

## Guide format rules

All installation guides in the phase roadmap (`docs/phase-02` onward)
follow the Documentation Standard defined in
[Phase 0 Volume 01](docs/phase-00-foundation/volume-01.md) — keep it
when editing:

1. A **Prerequisites** section stating which phases/steps must be done first.
2. A **`⚙️ ກຳນົດຄ່າກ່ອນເລີ່ມ`** block first, generating `/root/xxx-vars.env`
   with random secrets (`openssl rand …`), `chmod 600`.
3. Every code block labeled **`📍 ແລ່ນເທິງ: <VM name> (<IP>)`**.
4. Every step ends with a **`✅ echo`** confirmation.
5. A final **`✅ ກວດສອບ`** verification section.
6. A closing **`❗ ສະຫຼຸບຄ່າທີ່ຕ້ອງບັນທຶກ`** list of secrets to record.
7. A phase-closing **checklist** that gates the next phase.

Documentation language is Lao; technical terms and commands stay in English.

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
