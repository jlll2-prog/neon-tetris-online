# Swarm Rush para Recreo

Este ZIP incluye el proyecto completo. Para actualizar la versión original basta con copiar estos tres archivos respetando las rutas.

- public/games/mobcontrol.js contiene el nuevo juego. Mantiene el identificador mobcontrol.
- public/client.js conserva el juego activo al montar el módulo para registrar las estadísticas.
- server.js comunica el identificador anterior cuando un jugador se reconecta.

Mantén el mismo comando de inicio de Render. Las dependencias siguen siendo Express y Socket.IO. Para probar en local ejecuta npm install y npm start. Abre http://localhost:3000 en dos perfiles de navegador distintos, crea una sala de Swarm Rush, introduce el código en el otro perfil y pulsa Marcar listo en ambos.

## Partida

Arrastra o usa A/D o las flechas. La batería dispara sola. Cruza el multiplicador con las balas para abrir un abanico. Rompe las cajas doradas antes de que lleguen a tu línea. Al alcanzar siete cañones aparecen cajas de reparación y turbo. Cada cuarta oleada aparece un jefe.

Elige un rival pulsando sobre su nombre. Con 30 de energía envías una horda con 1. Con 60 envías dos titanes con 2. En móvil usa los botones inferiores. Sobrevive más que tus rivales. Cada baja suma un punto.

El navegador calcula el combate. El servidor retransmite ataques y estados y determina el último superviviente. El sistema confía en los clientes y está orientado a partidas entre amigos. Las estadísticas se guardan en cada navegador y se comparten con el antiguo módulo mobcontrol.
