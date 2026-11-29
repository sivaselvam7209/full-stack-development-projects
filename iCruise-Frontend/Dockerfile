# -------------------------------------------------------
# Stage 1 - Build React Application
# -------------------------------------------------------

FROM node:22-alpine AS builder

WORKDIR /app

ARG VITE_API_BASE_URL

ENV VITE_API_BASE_URL=${VITE_API_BASE_URL}

ARG VITE_OAUTH_CODE_SIGNIN=auto

ENV VITE_OAUTH_CODE_SIGNIN=${VITE_OAUTH_CODE_SIGNIN}

COPY package*.json ./

RUN npm ci || npm install

COPY . .

RUN npm run build


# -------------------------------------------------------
# Stage 2 - Production
# -------------------------------------------------------

FROM nginx:1.29-alpine

RUN rm -rf /usr/share/nginx/html/*

COPY --from=builder /app/dist /usr/share/nginx/html

COPY nginx.conf /etc/nginx/conf.d/default.conf

EXPOSE 80

CMD ["nginx","-g","daemon off;"]