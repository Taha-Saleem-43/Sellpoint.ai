FROM node:22-slim AS frontend
WORKDIR /ui
COPY frontend/package*.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

FROM python:3.12-slim
WORKDIR /srv
COPY backend/requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY backend/app ./app
COPY --from=frontend /ui/dist ./public
USER 65534:65534
EXPOSE 8000
CMD ["sh", "-c", "exec uvicorn app.hosted:app --host 0.0.0.0 --port \"${PORT:-8000}\""]
