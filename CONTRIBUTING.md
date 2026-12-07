# Contributing to Mantado

[Deutsch weiter unten](#deutsch)

Thank you for wanting to help. Mantado is maintained in spare time by one family, so small, focused changes are easiest to review.

## Before you start

- **Bugs and ideas** go into an [issue](https://github.com/nero0345/mantado/issues/new/choose). For anything bigger than a small fix, please open an issue first and describe what you want to change, so we can agree on the approach before you write code.
- **Security problems** never go into a public issue; see [SECURITY.md](SECURITY.md).

## Building and testing

How to build and run each part is described in [docs/ENTWICKLUNG.md](docs/ENTWICKLUNG.md) (German). The short version:

```bash
npm ci && npm run typecheck && npm test
```

```bash
cd apps/android && ./gradlew :wearlink:testDebugUnitTest :app:testDebugUnitTest :wear:testDebugUnitTest
```

```bash
npm run build -w @family-tasks/web && cd apps/desktop/src-tauri && cargo test
```

Every pull request runs these checks on GitHub (`.github/workflows/ci.yml`).

## What a good pull request has

- **Tests** for what it changes or fixes. A bug fix comes with a test that failed before.
- **Both languages.** German text in the code is the translation key; add the English version to `packages/shared/i18n/mantado.en.json`. A test finds missing translations.
- **The same behaviour everywhere.** Sync, recurrence and reminder rules live in `packages/shared` and are ported to Kotlin in the Android app. Shared test cases in `packages/shared/fixtures` keep both in step.
- **No secrets** in code or commits. New settings go into `.env.example` with a harmless example value.
- **Reasons for decisions.** Notable design decisions are recorded in [docs/ENTSCHEIDUNGEN.md](docs/ENTSCHEIDUNGEN.md) as `D-…` entries. If your change makes one, add an entry or describe it in the pull request and the maintainer will add it.

Commit messages and the documents in `docs/` are mostly in German. English is fine for issues, pull requests and commits.

## Licence

Mantado is licensed under the [GNU Affero General Public License v3.0 or later](LICENSE), with an additional permission for Google Play services described in [NOTICE](NOTICE). By contributing, you agree that your contribution is published under the same terms. There is no separate contributor agreement.

## Deutsch

Danke, dass du mithelfen willst. Mantado wird von einer Familie in der Freizeit gepflegt; kleine, klar umrissene Änderungen lassen sich am leichtesten prüfen.

- **Fehler und Wünsche** bitte als [Issue](https://github.com/nero0345/mantado/issues/new/choose) melden. Bei allem, was über eine kleine Korrektur hinausgeht, zuerst ein Issue aufmachen und beschreiben, was du ändern willst, damit wir uns über den Weg einig sind, bevor du Code schreibst.
- **Sicherheitslücken** nie öffentlich melden, sondern wie in [SECURITY.md](SECURITY.md#deutsch) beschrieben.
- **Bauen und testen:** [docs/ENTWICKLUNG.md](docs/ENTWICKLUNG.md), die Befehle stehen auch oben. Jeder Pull Request durchläuft dieselben Prüfungen auf GitHub.
- **Ein guter Pull Request** bringt Tests mit (bei einem Fehler einen, der vorher fehlschlug), hat jeden neuen Text auch auf Englisch in `packages/shared/i18n/mantado.en.json`, verhält sich auf allen Geräten gleich (Regeln in `packages/shared`, als Kotlin-Port in der Android-App, gemeinsame Testfälle in `packages/shared/fixtures`), enthält keine Geheimnisse (neue Einstellungen mit harmlosem Beispiel in `.env.example`) und nennt den Grund für größere Entscheidungen, die dann als `D-…` in [docs/ENTSCHEIDUNGEN.md](docs/ENTSCHEIDUNGEN.md) landen.
- **Lizenz:** Beiträge erscheinen unter derselben Lizenz wie Mantado, der [AGPL-3.0 oder später](LICENSE) mit der Zusatzerlaubnis aus [NOTICE](NOTICE). Eine eigene Beitragsvereinbarung gibt es nicht.
