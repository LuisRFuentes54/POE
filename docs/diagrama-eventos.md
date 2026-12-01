# Diagrama de Eventos — MLB Live Play-by-Play (Mets vs Braves)

Este documento resume el funcionamiento de la aplicación desde el punto de vista de la **Programación Orientada a Eventos (EDP)**: cómo se producen, propagan, encadenan y consumen los eventos sin acoplar los componentes entre sí.

---

## 1. Arquitectura General (Productores, Bus y Consumidores)

El servicio de negocio (`GameService`) no conoce a los clientes conectados ni a los módulos de estadísticas o auditoría. Su única responsabilidad es aplicar las reglas del béisbol y publicar **eventos de dominio** en el bus interno. Cada consumidor reacciona de forma independiente.

```mermaid
flowchart LR
    subgraph Clientes["Clientes Web (Navegadores)"]
        C1["Cliente A (Canal: channel:all)"]
        C2["Cliente B (Canal: channel:scoring)"]
    end

    subgraph Backend["Servidor Orientado a Eventos"]
        GW["GameGateway (WebSocket Entrada / Salida)"]
        GS["GameService (Productor de Eventos)"]
        BUS(("Bus de Eventos Interno"))

        subgraph Consumidores["Consumidores Desacoplados"]
            ST["StatsListener (Calcula métricas)"]
            AU["AuditLogListener (Bitácora e historial)"]
            BR["GameGateway Listeners (Difusión por salas)"]
        end
    end

    C1 -->|"play:pitch / play:hit / play:out / fan:reaction"| GW
    C2 -->|"channel:subscribe (scoring)"| GW
    GW -->|"Delega acción"| GS
    GS -->|"Emite eventos de dominio"| BUS

    BUS -->|"baseball.*"| ST
    BUS -->|"baseball.* y fan.*"| AU
    BUS -->|"baseball.* y fan.*"| BR

    BR -->|"Todos los eventos + state:sync"| C1
    BR -->|"Solo baseball.run.scored + state:sync"| C2
```

---

## 2. Flujo de Eventos en Cascada

Una de las ventajas clave de un diseño orientado a eventos es que una sola acción inicial puede disparar una cadena de eventos derivados de forma declarativa:

```mermaid
flowchart TD
    A["Cliente emite: play:pitch"] --> B["baseball.pitch.thrown"]
    B -->|"¿3 strikes?"| C["baseball.out.recorded (strikeout)"]
    B -->|"¿4 bolas?"| D["baseball.walk.awarded"]
    D -->|"¿Bases llenas?"| E["baseball.run.scored"]

    F["Cliente emite: play:hit"] --> G["baseball.hit.recorded"]
    G -->|"¿Corredor anota o Home Run?"| E

    H["Cliente emite: play:out"] --> I["baseball.out.recorded"]
    C -->|"¿3 outs?"| J["baseball.inning.changed"]
    I -->|"¿3 outs?"| J

    E --> K["Alerta en channel:all y channel:scoring"]
    J --> L["Cambio de turno: Mets <-> Braves"]
```

---

## 3. Secuencia en Tiempo Real: Ejemplo de Home Run

El siguiente diagrama muestra paso a paso qué ocurre cuando el **Cliente A** presiona el botón **HOME RUN** mientras el **Cliente B** está suscrito únicamente al canal de carreras (`channel:scoring`):

```mermaid
sequenceDiagram
    participant CA as Cliente A (channel:all)
    participant CB as Cliente B (channel:scoring)
    participant GW as GameGateway
    participant GS as GameService
    participant BUS as Bus de Eventos
    participant ST as StatsListener
    participant AU as AuditLogListener

    CA->>GW: emit("play:hit", { hitType: "homerun" })
    GW->>GS: recordHit("homerun")

    Note over GS: Calcula carreras y limpia bases
    GS->>BUS: emit("baseball.hit.recorded")
    BUS->>ST: Incrementa hits y homeRuns
    BUS->>AU: Registra jugada en historial
    BUS->>GW: Notifica hit al Gateway
    GW-->>CA: event:domain ("baseball.hit.recorded")
    Note over CB: No recibe el hit (solo escucha carreras)

    Note over GS: Al haber carreras, dispara evento derivado
    GS->>BUS: emit("baseball.run.scored")
    BUS->>ST: Incrementa runsScored
    BUS->>AU: Registra carrera en historial
    BUS->>GW: Notifica carrera al Gateway
    GW-->>CA: event:domain + event:scoring-alert
    GW-->>CB: event:domain + event:scoring-alert

    GW-->>CA: state:sync (marcador + estadísticas)
    GW-->>CB: state:sync (marcador + estadísticas)
```

---

## 4. Guía rápida para explicarlo en vivo

1. **Abre dos pestañas** en `http://localhost:3000`: deja la Pestaña 1 en **Todos los eventos (`channel:all`)** y cambia la Pestaña 2 a **Solo Carreras (`channel:scoring`)**.
2. **Haz 3 clics en Strike** en la Pestaña 1:
   - En los primeros 2 strikes solo verás `baseball.pitch.thrown`.
   - En el 3er strike verás la cascada automática: `baseball.pitch.thrown` → `baseball.out.recorded` (ponche), y el contador de Ponches (K) sube gracias al consumidor desacoplado de estadísticas.
3. **Haz clic en Sencillo y luego en Home Run**:
   - La Pestaña 1 recibe `baseball.hit.recorded` y `baseball.run.scored`.
   - La Pestaña 2 ignora el sencillo y el evento de hit, pero **sí recibe la alerta de carrera** cuando ocurre `baseball.run.scored`, demostrando el patrón **Publicador / Suscriptor (Pub-Sub) con filtrado por canales**.
4. **Activa la Simulación Automática**: cada 4.5 segundos el servidor genera jugadas por su cuenta y todos los navegadores se actualizan de forma reactiva.
