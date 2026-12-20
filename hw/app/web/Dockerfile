FROM node:22-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json* ./
RUN if [ -f package-lock.json ]; then npm ci; else npm install; fi

FROM node:22-alpine AS build
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
RUN npm run build

FROM node:22-alpine AS run
WORKDIR /app
ARG GIT_COMMIT=dev
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3430 HOSTNAME=0.0.0.0 GIT_COMMIT=${GIT_COMMIT}
COPY --from=build /app/.next/standalone ./
COPY --from=build /app/.next/static ./.next/static
COPY --from=build /app/public ./public
# db/init.ts อ่านไฟล์นี้ตอนรัน (standalone ไม่คัดลอกให้)
COPY --from=build /app/db/schema.sql ./db/schema.sql
# sharp (ย่อภาพก่อนส่งโมเดล · lib/ai-client.ts โหลดแบบ dynamic import จึงไม่ถูก trace เข้า standalone)
# คัดลอกทั้งต้นไม้ของ dependency จากขั้น deps · ใช้ shell เพื่อข้ามแพ็กเกจที่ไม่มีบนสถาปัตยกรรมนี้
COPY --from=deps /app/node_modules /tmp/nm
RUN set -e; cd /tmp/nm; mkdir -p /app/node_modules/@img; \
    for p in sharp color color-convert color-name color-string detect-libc is-arrayish semver simple-swizzle; do \
      if [ -d "$p" ]; then rm -rf "/app/node_modules/$p"; cp -r "$p" /app/node_modules/; fi; done; \
    for p in @img/sharp-*; do if [ -d "$p" ]; then cp -r "$p" /app/node_modules/@img/; fi; done; \
    cd /app; rm -rf /tmp/nm; node -e "require('sharp')" && echo "sharp ok"
RUN mkdir -p /data/uploads
EXPOSE 3430
CMD ["node", "server.js"]
