# uit.conative — web과 scheduler가 같은 이미지를 쓰고 실행 명령만 다르다(compose.yaml).

# 1단계: claude CLI를 고정 버전으로 받아 공식 manifest의 SHA256과 맞춰 본다.
FROM node:26.4.0-slim AS cli
# 올리는 방법은 docs/reference.md "Claude CLI 버전 올리기".
ARG CLAUDE_VERSION=2.1.330
ARG CLAUDE_RELEASES=https://downloads.claude.ai/claude-code-releases
RUN set -eu; \
    arch=$(dpkg --print-architecture); case "$arch" in amd64) platform=linux-x64 ;; arm64) platform=linux-arm64 ;; *) echo "지원하지 않는 아키텍처: $arch" >&2; exit 1 ;; esac; \
    base="$CLAUDE_RELEASES/$CLAUDE_VERSION"; \
    node -e 'fetch(process.argv[1]).then(r=>{if(!r.ok)throw new Error(r.status);return r.json()}).then(m=>console.log(m.platforms[process.argv[2]].checksum))' "$base/manifest.json" "$platform" > /tmp/checksum; \
    node -e 'fetch(process.argv[1]).then(r=>{if(!r.ok)throw new Error(r.status);return r.arrayBuffer()}).then(b=>require("fs").writeFileSync("/tmp/claude",Buffer.from(b)))' "$base/$platform/claude"; \
    echo "$(cat /tmp/checksum)  /tmp/claude" | sha256sum -c -; \
    install -m 0755 /tmp/claude /usr/local/bin/claude

# 2단계: 설치·빌드(프론트 → src/public, 백엔드 → src/dist) 뒤 개발 의존성을 덜어낸다.
FROM node:26.4.0-slim AS build
WORKDIR /app/src
COPY src/package.json src/package-lock.json ./
RUN npm ci
COPY src/front/package.json src/front/package-lock.json ./front/
RUN npm ci --prefix front
COPY src ./
RUN npm run build:front && npm run build && npm prune --omit=dev

# 3단계: 실행 이미지. 설정(src/config)은 넣지 않고 compose가 읽기 전용으로 마운트한다.
FROM node:26.4.0-slim
ENV NODE_ENV=production
WORKDIR /app/src
COPY --from=cli /usr/local/bin/claude /usr/local/bin/claude
COPY --from=build /app/src/package.json ./package.json
COPY --from=build /app/src/node_modules ./node_modules
COPY --from=build /app/src/dist ./dist
COPY --from=build /app/src/public ./public
RUN install -d -o node -g node /app/src/data
USER node
EXPOSE 8070
CMD ["node", "dist/bin/www.js"]
