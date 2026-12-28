SHELL := /bin/sh

export PATH := $(PATH):/opt/homebrew/bin
.PHONY: backend-build backend-test frontend-install frontend-build frontend-lint frontend-test mobile-check verify dev-db-up dev-db-down dev-backend dev-frontend

backend-build:
	cd server && ../bin/with-jdk mvn clean package -DskipTests

backend-test:
	cd server && ../bin/with-jdk mvn test

frontend-install:
	pnpm install --frozen-lockfile

frontend-build:
	pnpm --dir web run build

frontend-lint:
	pnpm --dir web run lint && pnpm --dir web run lint:style

frontend-test:
	pnpm --dir web run test:run

mobile-check:
	pnpm --dir mobile run typecheck
	pnpm --dir mobile run test:run
	pnpm --dir mobile run build:h5

verify:
	cd server && ../bin/with-jdk mvn verify
	pnpm --dir web run check
	pnpm --filter @saas-basics/plugin-real-estate typecheck
	pnpm --filter @saas-basics/core-sdk --filter @saas-basics/shared-domain run test:run
	$(MAKE) mobile-check

dev-db-up:
	docker compose up -d mysql

dev-db-down:
	docker compose down

dev-backend:
	cd server && SPRING_CONFIG_ADDITIONAL_LOCATION="optional:file:$(CURDIR)/.env[.properties]" ../bin/with-jdk mvn -pl saas-basics-app spring-boot:run

dev-frontend:
	pnpm --dir web run dev
