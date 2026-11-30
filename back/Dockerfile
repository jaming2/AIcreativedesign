FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production

COPY package.json package-lock.json ./
RUN npm ci --omit=dev

COPY src ./src
COPY db ./db

# 업로드 파일이 쌓이는 폴더 (볼륨으로 연결해 컨테이너를 지워도 파일이 남게 한다)
RUN mkdir -p /data/storage && chown -R node:node /data /app
USER node

EXPOSE 4000
HEALTHCHECK --interval=15s --timeout=3s --retries=5 CMD wget -qO- http://localhost:4000/api/health || exit 1
CMD ["node", "src/index.js"]
