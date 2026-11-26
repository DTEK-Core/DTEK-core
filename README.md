# DTEK Platform / DTEK Core

**Evidence-first Cybersecurity & Digital Trust Platform**

DTEK Core — реализованное B2B-ядро платформы управления цифровым доверием
активов. Оно собирает цифровые доказательства из инфраструктуры организации,
строит цифровую модель доверия и помогает CISO, аналитикам ИБ и
IT-администраторам видеть, каким объектам можно доверять, какие риски снижают
доверие и какие действия важнее выполнить первыми.

Платформа не заменяет SIEM, EDR, DLP, VM, CMDB или GRC. DTEK Core работает как Trust Intelligence layer поверх существующих процессов, выгрузок и инструментов безопасности.

Стратегическое продолжение зафиксировано в ADR-010: DTEK Core становится
режимом **DTEK Business**, а общий Trust Core поэтапно расширяется режимами
**DTEK Home**, **DTEK Personal**, **DTEK Exposure** и единым
**Knowledge & Remediation Center**. Это целевой Roadmap, а не описание уже
реализованных функций. Подробности: [DTEK Platform Vision](docs/product/DTEK_PLATFORM_VISION.md).

---

## Продуктовое Ядро

| Сущность | Назначение |
|---|---|
| **Trust Passport** | Evidence-backed цифровой паспорт доверия каждого объекта |
| **Trust Score** | 6-факторная оценка доверия объекта от 0 до 100 на основе рисков, атрибутов и evidence |
| **Trust Graph** | Граф связей и зависимостей между объектами, ручной в текущем MVP и автоматизируемый в следующих версиях |
| **Risk Registry** | Workflow ручных и импортированных рисков: owner, SLA, comments, origin, history и влияние на Trust Score |
| **Configurator** | Настройка весов Trust Score под отрасль и организацию |
| **Dashboard** | Управленческий обзор доверия, рисков и событий организации |

---

## Текущий Статус

**v0.15.0-dev — DTEK Business Functional pre-pilot MVP; Security Gate выполняется, SEC-01–04 и STAB-01–02 завершены, далее STAB-03.**

Функциональный MVP реализован и отполирован для первой демонстрации. Sprint 09 завершил упаковку Market MVP, Sprint 10 — Reporting Ready milestone, Sprint 11 — Evidence Onboarding Ready. Реализация Sprint 12 и Sprint 13 завершена вместе с пользовательской документацией и воспроизводимыми QA checklists; до закрытия milestones требуется ручная authenticated приёмка владельцем проекта.

Консолидация от 03.08.2026 завершила dependency hardening, включила contract-тесты в CI и синхронизировала эксплуатационную документацию. Linked Cloud baseline `001–027` подтверждён 26.11.2026: migrations 020–022 закрывают profile escalation и blocked-user access, 023–024 обеспечивают Object ↔ Risk tenant invariant, 025 защищает оба Trust Graph endpoint, 026 создаёт organization, owner membership, Trust Score config и audit event одной транзакцией, а 027 атомарно принимает приглашение и активирует membership. Реализация Sprint 13 и Sprint 14 завершена; authenticated QA Sprint 12/13 и остальные Pilot GO gates остаются `PENDING`. Sprint 15 завершил architecture/security foundation и developer handoff. Первый connector формально отложен до pilot admission evidence; CSV/XLSX остаётся активным ingestion path, runtime/UI/migrations/vendor не выбраны.

Контрольный аудит от 24.08.2026 зафиксировал четыре blocking finding в profile
privilege boundaries, blocked-user enforcement и cross-tenant связях Risk/Graph.
До их устранения коммерческий pilot запрещён. Следующий обязательный этап —
[Security & Stabilization Gate](tasks/SECURITY_STABILIZATION_GATE.md) со статусом
`IN PROGRESS / STAB-02 COMPLETE — STAB-03 NEXT`; это не новый продуктовый Sprint. Project ref и
migration parity `001–027` подтверждены 26.11.2026. Free Plan не предоставляет
managed backups; portable logical backup создан и прошёл integrity verification,
restore rehearsal остаётся `PENDING`.

Документы Sprint 01–15 перенесены без изменения содержания в
[`tasks/archive/`](tasks/archive/README.md). Sprint 16–35 описывают план
эволюции до первого DTEK Platform MVP и имеют статус `PLANNED / NOT STARTED`.
Они не отменяют blocking Gate и не разрешают начинать новую функциональность
до его фактического закрытия.

### Реализованные Маршруты

| Страница | Маршрут |
|---|---|
| Лендинг | `/` |
| Вход / регистрация | `/login`, `/register` |
| Сброс пароля | `/forgot-password`, `/reset-password` |
| Принятие приглашения | `/invite/[token]` |
| Создание организации | `/onboarding/create` |
| Онбординг wizard | `/onboarding/wizard` |
| Центр управления | `/dashboard` |
| Объекты | `/objects`, `/objects/[id]` |
| Trust Passport | `/objects/[id]/passport` |
| Trust Passport report | `/reports/passport/[id]` |
| Реестр рисков | `/risks` |
| Executive Report | `/reports/executive` |
| Trust Graph | `/graph` |
| Конфигуратор | `/configurator` |
| Пользователи и роли | `/users` |
| Настройки и аудит | `/settings` |

---

## Стек

| Слой | Технология |
|---|---|
| Frontend | Next.js App Router 15.x |
| UI | React 18, Tailwind CSS, Shadcn/UI |
| Язык | TypeScript strict mode |
| Backend / BaaS | Supabase Cloud |
| База данных | PostgreSQL 15 |
| Auth | Supabase Auth |
| Security | PostgreSQL RLS + RBAC + Server Actions |
| Deploy | Vercel |

---

## Быстрый Старт

```bash
git clone https://github.com/DTEK-Core/DTEK-core.git
cd DTEK-core
npm install
cp .env.example .env.local
npm run dev
```

Локальный адрес:

```text
http://localhost:3000
```

Обязательные переменные:

```bash
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=
NEXT_PUBLIC_APP_URL=
SUPABASE_FETCH_TIMEOUT_MS=2000
```

Если Supabase недоступен, см. [docs/development/TROUBLESHOOTING.md](docs/development/TROUBLESHOOTING.md).

---

## Команды

```bash
npm run dev
npm run type-check
npm run lint
npm run build
npm run test:import
npm run test:trust-explainability
npm run test:risk-workflow
npm run test:smoke
npm audit
```

---

## Структура

```text
app/                 Next.js App Router routes
components/ui/       Shadcn/UI components
components/shared/   Project components
lib/actions/         Server Actions
lib/supabase/        Supabase clients and config
lib/trust/           Trust Score calculation engine
lib/security/        Audit/security helpers
lib/validation/      Zod schemas
types/               TypeScript DB types
supabase/migrations/ PostgreSQL schema and RLS
design/              Approved visual prototype
docs/                Product, architecture, security, user docs
tasks/               Active gate, backlogs and planned Sprint 16–35
tasks/archive/       Immutable Sprint 01–15 history
diploma/             Учебная база автора и подготовка к защите
```

---

## Основные Документы

| Документ | Назначение |
|---|---|
| [diploma/README.md](diploma/README.md) | Полная учебная документация проекта: от основ до защиты диплома |
| [DOCUMENTATION_INDEX.md](DOCUMENTATION_INDEX.md) | Навигация по всей документации |
| `/Users/a000/Documents/Courses/50 — Проекты/DTEK Core.md` | Внешний Obsidian Project Control Center для управления стартапом |
| [ARCHITECTURE_DECISIONS.md](ARCHITECTURE_DECISIONS.md) | ADR — приоритетный источник архитектурных решений |
| [docs/product/DTEK_PLATFORM_VISION.md](docs/product/DTEK_PLATFORM_VISION.md) | Целевая продуктовая модель Business/Home/Personal/Knowledge |
| [docs/architecture/DTEK_PLATFORM_ARCHITECTURE.md](docs/architecture/DTEK_PLATFORM_ARCHITECTURE.md) | Целевая архитектура общего Trust Core и Workspace evolution |
| [docs/architecture/DTEK_PLATFORM_GAP_ANALYSIS.md](docs/architecture/DTEK_PLATFORM_GAP_ANALYSIS.md) | Разрыв между текущей реализацией и Platform MVP |
| [docs/security/DTEK_PLATFORM_SECURITY_PRINCIPLES.md](docs/security/DTEK_PLATFORM_SECURITY_PRINCIPLES.md) | Security/privacy boundaries новых режимов |
| [docs/product/PRODUCT_STRATEGY.md](docs/product/PRODUCT_STRATEGY.md) | Новая продуктовая стратегия и позиционирование |
| [docs/product/EVIDENCE_FIRST_STRATEGY.md](docs/product/EVIDENCE_FIRST_STRATEGY.md) | Evidence-first стратегия и новая роль автоматического наполнения |
| [docs/architecture/Evidence_First_Architecture.md](docs/architecture/Evidence_First_Architecture.md) | Целевая архитектура Discovery, Connector и Evidence layers |
| [docs/architecture/Connector_Framework_Architecture.md](docs/architecture/Connector_Framework_Architecture.md) | ADR-009 и единый adapter/ingestion contract Sprint 15 |
| [docs/architecture/Evidence_Layer_Data_Model.md](docs/architecture/Evidence_Layer_Data_Model.md) | Спецификация Evidence Layer и план будущей migration Sprint 15 |
| [docs/architecture/Normalization_Identity_Resolution.md](docs/architecture/Normalization_Identity_Resolution.md) | Спецификация canonical normalization, identity resolver и merge policy Sprint 15 |
| [docs/architecture/Confidence_Engine_Discovery_Inbox.md](docs/architecture/Confidence_Engine_Discovery_Inbox.md) | Спецификация Confidence Engine, candidates и Discovery Inbox Sprint 15 |
| [docs/security/CONNECTOR_SECURITY_MODEL.md](docs/security/CONNECTOR_SECURITY_MODEL.md) | Secret, RBAC/RLS, tenant, SSRF, audit и runtime security contract Sprint 15 |
| [docs/product/RUSSIAN_MARKET_CONNECTOR_SHORTLIST.md](docs/product/RUSSIAN_MARKET_CONNECTOR_SHORTLIST.md) | Research ranking, feasibility и pilot admission gates российских connector candidates |
| [docs/product/FIRST_CONNECTOR_CANDIDATE_DECISION.md](docs/product/FIRST_CONNECTOR_CANDIDATE_DECISION.md) | S15-T007: DEFER, CSV/XLSX baseline и условия пересмотра первого connector |
| [docs/development/CONNECTOR_FOUNDATION_HANDOFF.md](docs/development/CONNECTOR_FOUNDATION_HANDOFF.md) | S15-T008: единый implementation handoff и gates Connector Foundation |
| [docs/architecture/Evidence_Import_Schema.md](docs/architecture/Evidence_Import_Schema.md) | Контракт CSV/XLSX импорта объектов и рисков Sprint 11 |
| [docs/architecture/Evidence_Explainability_Model.md](docs/architecture/Evidence_Explainability_Model.md) | Спецификация объяснимости Trust Score Sprint 12 |
| [docs/architecture/Risk_Workflow_Data_Model.md](docs/architecture/Risk_Workflow_Data_Model.md) | Минимальная модель Pilot Risk Workflow Sprint 13 |
| [docs/user/TRUST_SCORE_GUIDE.md](docs/user/TRUST_SCORE_GUIDE.md) | Пользовательское объяснение Trust Score, reason cards, impact hints и Dashboard summary |
| [docs/user/IMPORT_GUIDE.md](docs/user/IMPORT_GUIDE.md) | Руководство по импорту, preview, source metadata и ошибкам |
| [docs/product/PRODUCT_ONE_PAGER.md](docs/product/PRODUCT_ONE_PAGER.md) | One-pager DTEK Core для CISO и первых пилотов |
| [docs/product/PILOT_OFFER.md](docs/product/PILOT_OFFER.md) | 14-дневный pilot offer для первых CISO-пилотов |
| [docs/product/PILOT_METRICS_FEEDBACK_LOOP.md](docs/product/PILOT_METRICS_FEEDBACK_LOOP.md) | Pilot scorecard, feedback cadence, WTP и connector demand evidence |
| [docs/product/SPRINT09_DOCUMENTATION_SYNC.md](docs/product/SPRINT09_DOCUMENTATION_SYNC.md) | Итоговая синхронизация Sprint 09 |
| [docs/user/REPORTS_AND_EXPORT_GUIDE.md](docs/user/REPORTS_AND_EXPORT_GUIDE.md) | Пользовательское руководство по отчётам и экспорту |
| [docs/testing/DATA_ONBOARDING_SMOKE_TEST_CHECKLIST.md](docs/testing/DATA_ONBOARDING_SMOKE_TEST_CHECKLIST.md) | Ручная приёмка Data Onboarding Sprint 11 |
| [docs/testing/EXPLAINABILITY_QA_CHECKLIST.md](docs/testing/EXPLAINABILITY_QA_CHECKLIST.md) | Ручная приёмка Evidence-backed Explainability Sprint 12 |
| [docs/testing/RISK_WORKFLOW_QA_CHECKLIST.md](docs/testing/RISK_WORKFLOW_QA_CHECKLIST.md) | Ручная authenticated приёмка Pilot Risk Workflow Sprint 13 |
| [docs/operations/BACKUP_RESTORE_RUNBOOK.md](docs/operations/BACKUP_RESTORE_RUNBOOK.md) | Backup/restore процедура Supabase, rehearsal и pilot RPO/RTO |
| [docs/operations/MONITORING_ERROR_HANDLING_PLAN.md](docs/operations/MONITORING_ERROR_HANDLING_PLAN.md) | Monitoring baseline, safe error handling, severity и incident response для пилота |
| [docs/roadmap/ROADMAP.md](docs/roadmap/ROADMAP.md) | Roadmap от текущего Gate до первого Platform MVP |
| [docs/roadmap/SPRINT_ROADMAP.md](docs/roadmap/SPRINT_ROADMAP.md) | Полная последовательность Sprint 16–35 |
| [docs/architecture/TECHNICAL_DEBT.md](docs/architecture/TECHNICAL_DEBT.md) | Технический долг и архитектурные риски |
| [docs/security/SECURITY_OVERVIEW.md](docs/security/SECURITY_OVERVIEW.md) | Обзор безопасности |
| [AI_DEVELOPMENT_GUIDE.md](AI_DEVELOPMENT_GUIDE.md) | Инженерный регламент для AI-разработки |
| [AGENTS.md](AGENTS.md) | Постоянный контекст Codex/AI-агента |

---

## Handoff Текущего Этапа

| Область | Состояние |
|---|---|
| Активная ветка | `develop` |
| Последний завершённый Sprint | Sprint 15 — Connector Foundation Ready / Runtime Deferred |
| Текущая разработка | Security & Stabilization Gate — `IN PROGRESS`; SEC-01–04 и STAB-01–02 завершены, STAB-03 следующий |
| Управление проектом | Obsidian Vault `/Users/a000/Documents/Courses/50 — Проекты/DTEK Core.md`, Development/Ideas/QA/Risk boards |
| Gate перед pilot release | [Security & Stabilization Gate](tasks/SECURITY_STABILIZATION_GATE.md), затем Master Pilot Readiness Checklist и ручная приёмка Sprint 12/13 |
| Production HTTP smoke | `npm run test:smoke` после `npm run build`; 18 public/protected route contracts |
| Monitoring baseline | GitHub/Vercel/Supabase signals, Health UI, severity/triage plan; provider activation pending |
| Pilot measurement | Scorecard, feedback loop и source inventory готовы; фактические pilot data pending |
| Pilot documentation | [Единый client/internal pack](docs/pilot/PILOT_DOCUMENTATION_PACK.md) готов; контакты и release evidence заполняются для кандидата |
| Схема БД | Linked parity local/remote `001–027` подтверждён 26.11.2026; migrations 023–025 закрывают Object ↔ Risk и Graph tenant isolation, 026 — atomic organization creation, 027 — atomic invitation acceptance |
| Автоматический baseline | type-check, ESLint, build, import, explainability и risk workflow contract tests |
| Стабильное функциональное ядро | Objects, Passport, Score, Risk Workflow, Dashboard, Configurator, import/export/reporting и Environment Health Check |
| Blocking области | Atomic organization/invitation flows, generated types, consolidated RLS и authenticated QA |
| Частичные области | Sprint 12/13 manual QA, source metadata как text block, автоматизация authenticated QA |
| Будущая архитектура | ADR-010 и Sprint 16–35 запланированы; runtime/UI/migrations не начаты |

Перед продолжением разработки обязательно прочитать `AGENTS.md`, `AI_DEVELOPMENT_GUIDE.md`, `ARCHITECTURE_DECISIONS.md`, `docs/product/PRODUCT_STRATEGY.md`, `docs/roadmap/ROADMAP.md`, текущий Sprint-документ и `docs/architecture/TECHNICAL_DEBT.md`.

Без нового ADR или решения владельца нельзя менять формулу Trust Score, product boundary, стек, RBAC/RLS, multi-tenant модель или начинать Connector Runtime. По явному решению владельца Sprint 13 начат до ручной приёмки Sprint 12; эта приёмка остаётся обязательным gate перед pilot release.

---

## Roadmap

Текущие обязательства и утверждённая последовательность:

1. Завершить Preflight и выполнить активный Security & Stabilization Gate.
2. Подтвердить Business baseline, authenticated QA и pilot release evidence.
3. Sprint 16–19: Workspace, Evidence/Finding, Remediation/Knowledge и scoped assessment foundations.
4. Sprint 20–24: Connector Runtime, Business discovery, findings, exposure paths и Business release.
5. Sprint 25–27: Home MVP через paired local collector и отдельный privacy/security gate.
6. Sprint 28–31: Personal MVP и ограниченный DTEK Exposure для собственных идентификаторов.
7. Sprint 32–35: Knowledge Center, continuous trust, unified governance и итоговый Platform release gate.

Native apps, general-purpose endpoint agent, marketplace, SIEM/EDR replacement,
SSO, on-prem и расширенный GRC остаются за границей первого Platform MVP.
Коннекторы, collectors, scanning и public intelligence развиваются только через
evidence-first архитектуру и capability-specific security gates.

Полный план: [docs/roadmap/SPRINT_ROADMAP.md](docs/roadmap/SPRINT_ROADMAP.md).

---

## Безопасность

DTEK Core хранит чувствительную информацию об инфраструктуре и рисках, поэтому безопасность является частью архитектуры:

- RBAC: `owner`, `analyst`, `admin`, `viewer`
- RLS на таблицах Supabase
- Server Action authorization
- Zod validation
- Security headers
- Rate limiting
- Security Audit Log
- no secrets in repository

Подробнее: [docs/security/SECURITY_OVERVIEW.md](docs/security/SECURITY_OVERVIEW.md).

---

`DTEK Core` · implemented Business foundation of DTEK Platform · **v0.15.0-dev / Functional pre-pilot MVP**
