# SECURITY_OVERVIEW.md — DTEK Core

`Версия: 1.6`
`Дата: 24.10.2026`
`Статус: Актуальный`

---

## Обзор безопасности платформы

DTEK Core — Evidence-first Trust Intelligence Platform. Поскольку платформа хранит чувствительные данные об инфраструктуре, уязвимостях, источниках данных и инцидентах безопасности, безопасность является неотъемлемым требованием, а не дополнительной опцией.

Расширение в Home, Personal, DTEK Exposure и scanning увеличивает attack
surface, но пока существует только в planning documentation. До новой
реализации обязательны consent, ownership, scan scope, workspace isolation,
PII/breach minimization, provider review, SSRF/command-injection controls,
collector authentication, resource limits, audit и deletion. Полный contract:
[DTEK_PLATFORM_SECURITY_PRINCIPLES.md](DTEK_PLATFORM_SECURITY_PRINCIPLES.md).

---

## Уровни защиты

Защита платформы реализована на четырёх уровнях:

### Уровень 1 — Сетевой и транспортный

- **TLS/HTTPS** — все соединения зашифрованы (Vercel enforces HTTPS)
- **Security Headers** — CSP, X-Frame-Options, X-Content-Type-Options, Permissions-Policy, Referrer-Policy (настроены в `next.config.mjs`)
- **Rate Limiting** — IP-based: `/invite/*` и `/join` 10 req/60s, `/api/*` 60 req/60s
- **Payload Limit** — запросы > 100 KB отклоняются (413)

### Уровень 2 — Аутентификация и сессии

- **Auth Provider**: Supabase Auth (JWT, Email+Password)
- **Password Reset** — email-подтверждение через Supabase SMTP
- **Invite Flow** — manual bearer link с 64-hex token, сроком 7 дней, noindex и server-side validation
- **Session Management** — JWT в httpOnly cookies (Next.js middleware)
- **Middleware Guard** — все `/app/*` маршруты требуют активной сессии

### Уровень 3 — Авторизация (RBAC)

Четыре роли с разграничением по принципу минимальных привилегий:

| Роль | Ключ БД | Возможности |
|---|---|---|
| Владелец | `owner` | Полный контроль над организацией |
| Аналитик ИБ | `analyst` | Объекты, риски, паспорта, конфигуратор |
| Администратор | `admin` | Инфраструктурные объекты, просмотр рисков и графа |
| Наблюдатель | `viewer` | Только просмотр |

RBAC проверяется **на сервере** в каждом Server Action. Клиентская видимость элементов UI — дополнительная мера, но не единственная.

### Уровень 4 — Изоляция данных (RLS)

Row Level Security в PostgreSQL (Supabase) гарантирует:
- Пользователь видит только данные своей организации
- Обход через прямые запросы к Supabase API невозможен
- Каждая таблица имеет собственные RLS-политики
- `SUPABASE_SERVICE_ROLE_KEY` используется только в Server Actions, никогда на клиенте

### Уровень 5 — Evidence / Connector Security

ADR-007 добавляет будущие источники данных и коннекторы. Для них обязательны:

- secrets только server-side;
- `organization_id` и RLS для всех evidence/source tables;
- audit events для import/sync/connect/disconnect;
- safe error handling без раскрытия tokens/passwords;
- idempotent sync;
- отдельный security review до первого production connector.

ADR-009 дополнительно запрещает connector direct write в бизнес-таблицы,
фиксирует opaque secret reference, bounded/idempotent runs, safe error contract,
system-actor audit и обязательные SSRF/two-tenant gates. S15-T005 выбирает
Supabase Vault для dynamic tenant credentials и утверждает write-only secret
lifecycle, connector RBAC/RLS, service-credential boundary, allowlisted public
egress, hostile-source validation, safe audit и security acceptance gates.

Полные contracts:

- [`Connector_Framework_Architecture.md`](../architecture/Connector_Framework_Architecture.md);
- [`CONNECTOR_SECURITY_MODEL.md`](CONNECTOR_SECURITY_MODEL.md);
- [`CONNECTOR_FOUNDATION_HANDOFF.md`](../development/CONNECTOR_FOUNDATION_HANDOFF.md).

Sprint 15 закрыт как `Connector Foundation Ready / Runtime Deferred`. Ни Vault,
ни connector/evidence tables, ни egress runtime не развёрнуты. Решение T007
`DEFER` может быть пересмотрено только после pilot admission evidence; затем
каждая реализация отдельно проходит migration, two-tenant, SSRF, hostile-input,
audit и recovery gates.

---

## Реализованные меры безопасности (Sprint 01–14)

| Мера | Sprint | Статус |
|---|---|---|
| Auth Middleware & Route Guards | S01 | ✅ |
| RBAC на уровне Server Actions | S01–S03 | ✅ |
| RLS-политики на всех таблицах | S01 (014 миграций) | ✅ |
| Security Headers (CSP, X-Frame-Options, ...) | S06 | ✅ |
| IP Rate Limiting | S06 | ✅ |
| Payload Size Guard | S06 | ✅ |
| Zod Input Validation | S06 | ✅ |
| RLS Hardening (migration 016) | S06 | ✅ |
| Security Audit Log | S06 | ✅ |
| RBAC Fixes (migration 017 + SA changes) | S06 | ✅ |
| Import Audit Events без raw CSV data | S11 | ✅ |
| Risk Workflow Audit Events без UUID и comment body | S13 | ✅ |
| Audit Log privileged-read RLS (migration 019) | S13 | ✅ |
| Profile privilege boundaries (migration 020) | Security Gate SEC-01 | ✅ |
| Blocked membership access revocation (migration 021) | Security Gate SEC-02 | ✅; browser QA pending |
| Blocked profile reactivation guard (migration 022) | Security Gate SEC-02 | ✅; service-role bypass denied |
| Object ↔ Risk tenant invariant (migrations 023–024) | Security Gate SEC-03 | ✅ linked parity `001–024`; browser QA pending |
| Trust Graph endpoint tenant invariant (migration 025) | Security Gate SEC-04 | ✅ linked parity `001–025`; browser QA pending |
| Atomic organization creation (migration 026) | Security Gate STAB-01 | ✅ linked parity `001–026`; browser QA pending |
| Atomic invitation acceptance (migration 027) | Security Gate STAB-02 | ✅ linked parity `001–027`; browser QA pending |
| Environment Health Check без secrets/raw errors, owner/admin | S14 | ✅ |
| Monitoring/Error Handling Plan с redaction и incident severity | S14 | ✅ |
| Connector Security Model specification | S15 | ✅; runtime gates pending |

---

## Security Audit Log

Журнал аудита доступен в `/settings` → «Журнал аудита» для ролей
`owner` и `admin`. В Sprint 08 журнал получил визуальные категории
событий (`Доступ`, `Конфиг`, `Пользователи`, `Система`), клиентский
фильтр по категории, иконки событий и отображение инициатора с
мини-аватаром.

Sprint 11 добавляет события `import.objects_completed`,
`import.risks_completed` и `import.failed`. Они содержат источник и
агрегированные счётчики результата, но не содержимое CSV/XLSX, IP-адреса,
описания объектов/рисков или source record identifiers.

Sprint 13 добавляет события `risk.owner_changed`, `risk.due_date_changed` и
`risk.status_changed`. Они создаются после успешной mutation и содержат только
безопасный before/after context: display names, даты, SLA и статусы. В metadata
не передаются внутренние UUID, description, import source и текст комментариев.
Migration 019 дополнительно ограничивает прямой RLS SELECT журнала ролями
`owner` и `admin`; одной только скрытой вкладки UI недостаточно для RBAC.

Environment Health Check в Sprint 14 запускается только по запросу в Settings
для `owner/admin` и повторно авторизуется в Server Action. Клиент получает
только allowlisted status/detail/duration: значения env, URL, project ref,
ключи, cookies, UUID, tenant rows и raw Supabase errors не возвращаются.

Invitation Delivery в Sprint 14 использует manual link как официальный MVP
path. `/invite/{token}` доступен без auth cookie, но rate-limited; token
валидируется до DB query и не содержит internal IDs. Accept-flow не
переносит аккаунт между организациям, а audit metadata не содержит token.
Migration 027 выполняет membership activation, single-use invitation consume и
`invitation.accepted` одной authenticated транзакцией; identity берётся из
`auth.uid()` и подтверждённого `auth.users.email`, а signup без session не
предоставляет tenant access до безопасного повторного вызова.
Полный contract описан в
[`INVITATION_DELIVERY_RUNBOOK.md`](../operations/INVITATION_DELIVERY_RUNBOOK.md).

Sprint 14 Monitoring & Error Handling Plan разделяет operational provider logs
и Security Audit Log, запрещает payload/secrets/tenant IDs в incident evidence,
определяет safe error categories, severity и response flow. Подключение
стороннего telemetry SDK не выполнялось; provider notifications и incident
rehearsal проверяются как отдельный release gate. Полный план:
[`MONITORING_ERROR_HANDLING_PLAN.md`](../operations/MONITORING_ERROR_HANDLING_PLAN.md).

Экспорт, retention-политики и расширенные расследовательские фильтры
остаются в плане Sprint 09+.

---

## Связанные документы

| Документ | Содержание |
|---|---|
| [RBAC_MODEL.md](RBAC_MODEL.md) | Подробная матрица прав доступа |
| [CONNECTOR_SECURITY_MODEL.md](CONNECTOR_SECURITY_MODEL.md) | Secret storage, connector RBAC/RLS, SSRF, audit и acceptance gates |
| [DTEK_PLATFORM_SECURITY_PRINCIPLES.md](DTEK_PLATFORM_SECURITY_PRINCIPLES.md) | Security/privacy boundaries Business, Home, Personal, Exposure и Knowledge |
| [RLS_MODEL.md](RLS_MODEL.md) | RLS-политики для каждой таблицы |
| [THREAT_MODEL.md](THREAT_MODEL.md) | Угрозы и контрмеры |
| [SECURE_SDLC.md](SECURE_SDLC.md) | Процесс безопасной разработки |
| [SECURITY_REQUIREMENTS.md](SECURITY_REQUIREMENTS.md) | Требования к безопасности |
| [SECURITY_TESTING_PLAN.md](SECURITY_TESTING_PLAN.md) | План тестирования безопасности |
| [VULNERABILITY_MANAGEMENT.md](VULNERABILITY_MANAGEMENT.md) | Управление уязвимостями |
| [DEPENDENCY_MANAGEMENT.md](DEPENDENCY_MANAGEMENT.md) | Управление зависимостями |
| [DEPENDENCY_AUDIT_S06.md](DEPENDENCY_AUDIT_S06.md) | Аудит зависимостей Sprint 06 |

---

## Планы безопасности (Sprint 09+)

- Расширенное тестирование безопасности (SAST, dependency scanning)
- ФСТЭК-ориентированные требования для enterprise
- 2FA (TOTP)
- Audit Log расширение (экспорт, фильтры, retention)
- Secure SDLC в CI/CD
- Реализация Connector Security Model только после пересмотра T007, выбора
  pilot-backed source и прохождения gates
- Security & Stabilization Gate до Sprint 16
- workspace isolation и assessment execution threat model в Sprint 16–19
- отдельные Business, Home, Personal и Platform release gates
- ownership/consent, anti-doxxing, SSRF, scanner sandbox/resource controls

*Подробнее: [SECURE_SDLC.md](SECURE_SDLC.md)*
