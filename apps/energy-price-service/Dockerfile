FROM node:24-bookworm-slim
WORKDIR /opt/redx
COPY dist/ /opt/redx/
RUN echo '{"type":"module"}' > package.json
ENV NODE_ENV=production
CMD ["node", "apps/energy-price-service/src/main.js"]
