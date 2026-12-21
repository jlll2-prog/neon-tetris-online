# Usa una imagen ligera de Node.js
FROM node:20-slim

# Establece el directorio de trabajo
WORKDIR /app

# Copia los archivos de dependencias e instálalas
COPY package*.json ./
RUN npm install --production

# Copia el resto del código de la aplicación
COPY . .

# Expone el puerto en el que escucha tu servidor
EXPOSE 3000

# Comando para iniciar la aplicación
CMD ["node", "server.js"]
