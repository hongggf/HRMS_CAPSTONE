# Stage 1: Build Vite / React SPA
FROM node:20-alpine AS builder

WORKDIR /app

# Copy dependency specifications
COPY package*.json ./
RUN npm ci

# Copy source code and build
COPY . .

# Set build-time environment variables
ENV VITE_API_BASE_URL=http://localhost:3000/api/v1
ENV VITE_APP_TITLE="HRMS Enterprise Portal"

RUN npm run build

# Stage 2: Production Nginx Server
FROM nginx:alpine

# Copy nginx SPA configuration
COPY nginx.conf /etc/nginx/conf.d/default.conf

# Copy build artifacts to nginx html directory
COPY --from=builder /app/dist /usr/share/nginx/html

EXPOSE 80

CMD ["nginx", "-g", "daemon off;"]
