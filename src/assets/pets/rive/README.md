# FloatPlan Rive 2D Mascot Assets

Drop compiled `.riv` files here to automatically upgrade each companion pet from watercolor PNG + spring physics to full Rive 2D skeletal & mesh animation:

- `lanzai.riv` — 澜仔 (Dewdrop)
- `tuanzi.riv` — 团子 (Cat)
- `ata.riv` — 阿獭 (Otter)

## Contract (`src/lib/riveMascotContract.ts`)
- **Artboard**: `Main` (`512 × 512`, rim baseline at `Y = 400`)
- **State Machine**: `PetSM`
- **Inputs**: `mood` (Number 0–5), `lookX` (-100..100), `lookY` (-100..100), `dockSide` (0/1), `isHover` (Bool), `isPressed` (Bool), `trigCelebrate`, `trigPat`, `trigFeed`, `trigBlink` (Triggers)
- **Events**: `onJumpApex`, `onLandImpact` (automatically fires `hudStore.triggerCapsuleRipple`)

Separated watercolor rigging parts for **澜仔** are included in `./lanzai-parts/` along with `manifest.json`.
