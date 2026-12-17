# Dual N-Back

Applicazione web di allenamento cognitivo **Dual N-Back** in italiano, con grafica tattile e minimalista ispirata al design industriale moderno, due temi calibrati (**Ceramica** chiaro e **Ardesia** scuro) e doppio motore audio (sintesi vocale e toni armonici Web Audio).

## Caratteristiche principali

- **Livello N adattivo (1-Back – 9-Back)**: regola automaticamente la difficoltà a fine round (≥ 80% sale di livello, < 50% scende di livello).
- **Sequenza bilanciata**: genera round con prove di riscaldamento iniziali e distribuzione equilibrata di corrispondenze solo posizione, solo suono e doppie (*dual match*).
- **Doppio canale audio**:
  - **Voce (Lettere)**: pronuncia delle 8 lettere classiche (`C, H, K, L, Q, R, S, T`) tramite Web Speech API con fallback automatico su toni Web Audio se le voci di sistema non sono disponibili.
  - **Toni Musicali**: 8 note armoniche calibrate con sintetizzatore Web Audio API.
- **Metriche complete**: precisione per canale (formula *Brain Workshop*: `corretti / (corretti + mancati + falsi allarmi)`), indice di sensibilità `d'`, storico della sessione e grafico di andamento.

## Controlli

- **Tastiera**:
  - `A`: Corrispondenza **Posizione**
  - `L`: Corrispondenza **Suono**
  - `Spazio`: Avvia round / Pausa / Riprendi
  - `Esc`: Chiudi finestre modali
- **Mouse / Touch**: pulsanti dedicati per Posizione e Suono sotto la griglia 3×3.

## Avvio e test

```bash
# Avvia il server su http://localhost:8080
npm start

# Esegui i test del motore di gioco
npm test
```
