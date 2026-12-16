# Tianshu Cloud (`saas_basics`) · AI-Native Multi-Tenant Enterprise SaaS Foundation

<p align="center">
  <a href="./README.md">简体中文</a> | <b>English</b>
</p>

<p align="center">
  <a href="https://github.com/SeanCode-super/saas_basic/actions/workflows/ci.yml"><img src="https://github.com/SeanCode-super/saas_basic/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <a href="https://github.com/SeanCode-super/saas_basic/releases"><img src="https://img.shields.io/github/v/release/SeanCode-super/saas_basic?include_prereleases&label=Release" alt="Release"></a>
  <img src="https://img.shields.io/badge/Spring%20Boot-4.1.2-brightgreen.svg" alt="Spring Boot">
  <img src="https://img.shields.io/badge/Java-27-blue.svg" alt="Java 27">
  <img src="https://img.shields.io/badge/Vue-3.5-green.svg" alt="Vue 3.5">
  <img src="https://img.shields.io/badge/uni--app-Vue%203-blueviolet.svg" alt="uni-app">
  <img src="https://img.shields.io/badge/Flowable-8.x%20BPMN-orange.svg" alt="Flowable">
  <img src="https://img.shields.io/badge/Flyway-V1--V94-teal.svg" alt="Flyway V1-V94">
  <img src="https://img.shields.io/badge/Tests-234%20Backend%20%2B%20E2E-brightgreen.svg" alt="Tests">
  <img src="https://img.shields.io/badge/License-Apache%202.0-orange.svg" alt="Apache-2.0">
</p>

**Tianshu Cloud (`saas_basics`)** is an open-source, industry-neutral, **AI-native multi-tenant SaaS & Agent orchestration foundation** built as a clean modular monolith (`Java 27 + Spring Boot 4.1 + Vue 3.5 + TypeScript + uni-app`).

Unlike typical CRUD admin templates, it combines fail-closed multi-tenant SQL isolation, RFC 9562 UUIDv7 identity/organization modeling, controllable end-to-end API transport encryption (`X25519 + AES-256-GCM`), a **universal multi-protocol LLM gateway** (OpenAI-compatible, native Anthropic, Gemini, Azure OpenAI, Ollama), and a **visual multi-node DAG Agent orchestration studio** under the **Apache-2.0** license.

---

## ✨ Key Differentiators

- **🏢 Fail-Closed Multi-Tenancy & Customer Workspace Isolation**: MyBatis-Plus `TenantLineInnerInterceptor` row isolation, wildcard subdomain extraction (`X-Tenant-Code`), tenant quotas, package app entitlements, strict customer-workspace route & UI isolation, and tenant disaster-recovery ZIP snapshot export/restore (`V69`).
- **🔐 End-to-End API Transport Crypto, Passkeys, SCIM 2.0 & Self-Service IAM (`V65`–`V91`)**: Dynamically toggleable (`OFF / OPTIONAL / REQUIRED`) `X25519 + HKDF-SHA256 + AES-256-GCM` payload & query encryption with replay protection, **WebAuthn Passkeys (`V91`)**, **OIDC PKCE (`RFC 7636`)**, **SCIM 2.0** provisioning (`/scim/v2/*`), self-service OTP password reset & invite onboarding, content-negotiated **RFC 9457 Problem Details**, HMAC Open API replay guard, and `before_json` / `after_json` audit diffs.
- **🤖 Universal All-Model AI Gateway & Visual DAG Agent Orchestration (`saas-basics-module-ai`, `V63`–`V93`)**:
  - **Native Multi-Protocol Model Hub (`V93`)**: Pure JDK `HttpClient` adapters (zero vendor SDK lock-in in domain) for **OpenAI-compatible**, **Anthropic Claude** (`/v1/messages`), **Google Gemini** (`:generateContent`), **Azure OpenAI**, and **Ollama** (`/api/chat` & `/api/tags`, keyless local support), with **14 vendor presets**, automatic model discovery, and per-node **fallback chains**;
  - **Visual Multi-Node DAG Agent Studio (`V93`)**: Interactive SVG canvas supporting 11 node types (`START`, `LLM`, `CONDITION`, `PARALLEL` via Java 27 virtual threads with tenant/auth context propagation, `LOOP`, `KNOWLEDGE_RAG`, `TOOL_MCP`, `SUB_AGENT`, SSRF-checked `HTTP_REQUEST`, `CODE_TEMPLATE`, `END`), Kahn topological cycle detection, and full per-node execution trace persistence;
  - **Enterprise AI Governance (`V64`–`V92`)**: **OpenTelemetry GenAI** semantic spans, **bidirectional MCP Streamable HTTP (`2025-03-26`)** Client + Server (`/api/ai/mcp/server`), human approval checkpoints, Redis Lua per-tenant RPM rate limiting, `⌘K` Command Router, tenant-scoped **NL2SQL Data Copilot**, **Hybrid RAG + Eval**, and **LoRA Fine-Tune Studio**.
- **🔔 CloudEvents 1.0 Webhooks & Persistent Messaging Ledger (`V75`)**: SSRF-protected outbound webhook subscriptions signed with `X-Webhook-Signature-256` HMAC-SHA256, DLQ replay UI (`IntegrationCallbackSection`), SMTP/SSL mail dispatch & SQL delivery ledger (`int_message_delivery_log`), and deterministic local SVG payment QR rendering.
- **🎨 Spatial 3-Zone Topbar, Dark Mode & Digital Identity (`V74`–`V75`)**: Decluttered Apple Control-Center-style `QuickLaunchpadPopover`, true Light/Dark/System theme synchronization, XSS-safe Markdown AI streaming drawer with Abort support, real dashboard RTT/metering telemetry, and PC/Mobile workspace sync.
- **🗂 AWS SigV4 Object Storage & Per-Business File Routing (`V74`–`V75`)**: Real **AWS Signature Version 4 (`AWS4-HMAC-SHA256`)** S3/MinIO/OSS/COS/OBS signing with presigned PUT/GET URLs, fail-closed upload propagation, per-`bizType` upload mode routing, and explicit missing-storage-source blocking.
- **📤 Global Async Export Queue, Print Center & Flowable BPMN 2.0**: Sync/async exports with watermarks, data masking & scheduled reports (`DownloadCenterView`), VAT/purchase/reimbursement print previews (`PrintCenterView`), and a standalone Flowable 8.x workflow service (`saas-basics-workflow-app`).

---

## 📸 Platform Previews

| Overview Dashboard & Beginner Quick-Launch (`v0.3.1`) | Visual Multi-Node DAG Agent Studio (`V93`) |
| :---: | :---: |
| <img src="docs/images/pc_dashboard_v031.png" width="460" alt="Dashboard and Quick-Launch" /> | <img src="docs/images/pc_ai_agent_dag.png" width="460" alt="Visual DAG Agent Studio" /> |
| **Universal Multi-Protocol AI Model Hub (`V93`)** | **Multi-Entity Legal Org & Dept Workbench (`V25`+`V94`)** |
| <img src="docs/images/pc_ai_model_hub.png" width="460" alt="Universal AI Model Hub" /> | <img src="docs/images/pc_org_multi_entity.png" width="460" alt="Multi-Entity Organization Center" /> |
| **Flowable BPMN 2.0 Workflow** | **DevOps Service & CI Console** |
| <img src="docs/images/pc_workflow_flowable.png" width="460" alt="Flowable Workflow" /> | <img src="docs/images/pc_devops_service.png" width="460" alt="DevOps Console" /> |

---

## 🏗️ Repository Layout

```text
saas_basics/
├── server/                            # Spring Boot 4.1 modular monolith + Flowable service (JDK 27)
│   ├── saas-basics-common/            # Shared contracts, exceptions, storage gateway SPI
│   ├── saas-basics-framework/         # Vault crypto, X25519+GCM filter, Lua rate limit, OTel, tenant interceptor
│   ├── saas-basics-app/               # Main API host (:8080) & Flyway migrations (V1 ~ V94)
│   ├── saas-basics-workflow-app/      # Standalone Flowable 8.x BPMN runtime (:8085)
│   └── saas-basics-module-*/          # ai, audit, codegen, dashboard, file, iam, integration, organization, scheduler, system, tenant, workflow
├── web/                               # Vue 3.5 + TypeScript + Vite 6 + Element Plus PC Console (:9527)
├── mobile/                            # uni-app + Vue 3 + TypeScript cross-platform client (:5173, H5 / WeChat MP / App)
├── docs/                              # Architecture whitepaper, Roadmap, ADR, and 15 operational manuals
└── compose.yaml                       # Local MySQL 8.3 + Redis 7.2 stack
```

---

## ⚡ Quick Start

1. **Start MySQL 8.3 & Redis 7.2**
   ```bash
   docker compose up -d
   ```
2. **Start Backend (`server/`, runs Flyway `V1`–`V94` automatically)**
   ```bash
   cd server
   mvn -pl saas-basics-app -am spring-boot:run
   ```
3. **Start PC Console (`web/`)**
   ```bash
   cd web
   npm install && npm run dev
   ```
   Open `http://localhost:9527` (`platform` / `tenant-ce`, demo admin: `admin` / `Admin@123456`).
4. **Run Verification Gates**
   ```bash
   cd server && mvn verify              # 234 JUnit + Testcontainers MySQL + ArchUnit tests
   cd web && npm run check              # vue-tsc + vite build + eslint + stylelint + vitest
   cd web && npm run test:e2e           # Playwright full-stack E2E suite
   cd mobile && npm test && npm run build:h5
   ```

---

## 🗺️ Roadmap & Engineering Standards

See [`docs/ROADMAP.md`](./docs/ROADMAP.md) and [`CONTRIBUTING.md`](./CONTRIBUTING.md) for milestone tracking (`M0`–`M5` implemented with green CI across Backend, Frontend, and Mobile) and contribution guidelines. Security vulnerabilities can be reported via [`SECURITY.md`](./SECURITY.md).

## 📄 License

Licensed under the [Apache License 2.0](./LICENSE).
