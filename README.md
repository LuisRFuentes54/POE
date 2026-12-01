# ⚾ MLB Live Play-by-Play — Demo de Programación Orientada a Eventos (NestJS + Socket.IO)

Aplicación de demostración construida con **NestJS**, **@nestjs/event-emitter (EventEmitter2)** y **Socket.IO** que sirve un cliente HTML interactivo para ilustrar los principios de la **Programación Orientada a Eventos (Event-Driven Programming)**.

## Arquitectura Orientada a Eventos

El proyecto separa claramente **Productores**, **Bus de Eventos** y **Consumidores desacoplados**:

```
Cliente HTML (Socket.IO)
   │  emit('play:pitch' | 'play:hit' | 'play:out' | 'fan:reaction' | ...)
   ▼
GameGateway (WebSocket Gateway)
   │  invoca acción de negocio
   ▼
GameService (Productor)  ──►  EventEmitter2 (Bus de Eventos interno)
                                 ├──► StatsListener      (@OnEvent) → actualiza métricas sin acoplarse al juego
                                 ├──► AuditLogListener   (@OnEvent) → registra bitácora y logs del servidor
                                 └──► GameGateway        (@OnEvent) → difunde en tiempo real por Socket.IO
```

### Conceptos demostrados

1. **Desacoplamiento productor/consumidor**: `GameService` (`src/game/game.service.ts`) no importa ni conoce a `StatsListener`, `AuditLogListener` ni a `GameGateway`. Solo emite eventos de dominio.
2. **Eventos en cascada**: una sola acción puede disparar varios eventos encadenados:
   - 3er Strike → `baseball.pitch.thrown` → `baseball.out.recorded` → (si es el 3er out) `baseball.inning.changed`.
   - 4ta Bola con bases llenas → `baseball.pitch.thrown` → `baseball.walk.awarded` → `baseball.run.scored`.
   - Home Run → `baseball.hit.recorded` → `baseball.run.scored`.
3. **Suscripción selectiva por salas (Pub-Sub con Socket.IO Rooms)**: cada navegador puede suscribirse a `channel:all` (todos los eventos) o `channel:scoring` (solo carreras anotadas).
4. **Broadcast multi-cliente en tiempo real**: abrir dos o más pestañas permite ver cómo el marcador, el diamante de bases, las estadísticas, el contador de espectadores y las reacciones de fanáticos se sincronizan al instante.

## Cómo ejecutar

```bash
npm install
npm run start:dev
```

Luego abre `http://localhost:3000` en tu navegador (preferiblemente en **dos pestañas** a la vez para probar la sincronización y el filtrado por canales).

Para compilar y correr en modo producción:

```bash
npm run build
npm start
```

## Diagrama de Eventos

Puedes consultar los diagramas de arquitectura, flujo en cascada y secuencia en tiempo real en [`docs/diagrama-eventos.md`](docs/diagrama-eventos.md).

## Catálogo de Eventos

### Eventos WebSocket (Cliente → Servidor)
| Evento | Payload | Descripción |
| --- | --- | --- |
| `play:pitch` | `{ type: 'strike' \| 'ball' }` | Registra un lanzamiento |
| `play:hit` | `{ hitType: 'single' \| 'double' \| 'triple' \| 'homerun' }` | Registra un batazo |
| `play:out` | `{ reason: 'groundout' \| 'flyout' \| 'strikeout' }` | Registra un out |
| `game:simulate-toggle` | *(vacío)* | Activa/detiene jugadas automáticas cada 4.5 s |
| `game:reset` | *(vacío)* | Reinicia el partido |
| `channel:subscribe` | `{ channel: 'all' \| 'scoring' }` | Cambia la sala de suscripción del cliente |
| `fan:reaction` | `{ fanName, emoji, message }` | Envía una reacción a todos los clientes |

### Eventos de Dominio Internos (`EventEmitter2`)
- `baseball.pitch.thrown`
- `baseball.walk.awarded`
- `baseball.hit.recorded`
- `baseball.out.recorded`
- `baseball.run.scored`
- `baseball.inning.changed`
- `baseball.game.reset`
- `fan.reaction.sent`
