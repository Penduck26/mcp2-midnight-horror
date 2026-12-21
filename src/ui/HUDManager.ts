import type { MapInteractableConfig, MCPFreshMapData, MicroZoneConfig } from '../types/map';
import {
  REAL_PLACE_NAMES,
  STORY_ITEM_LABELS,
  STORY_NOTICES,
  type NoticeId,
  type StoryQuestManager,
  type TargetZoneHint,
} from '../story/StoryQuestManager';

export interface HUDCallbacks {
  onStartGame: () => void;
  onToggleQuality: () => boolean;
  onGetQuality: () => boolean;
  onToggleMute: () => boolean;
  onGetMuted: () => boolean;
  onSetSensitivity: (val: number) => void;
  onGetSensitivity: () => number;
  onToggleFlashlight: () => boolean;
  onToggleZoom: () => boolean;
  onQuickTurn180: () => void;
  onOpenFloorplan: () => void;
  onInteractClick: () => void;
  onJoystickMove: (x: number, y: number) => void;
  onModalStateChange: (open: boolean) => void;
  onKeypadSubmit: (code: string) => { ok: boolean; message: string };
}

export class HUDManager {
  private readonly root: HTMLElement;
  private readonly mapData: MCPFreshMapData;
  private readonly callbacks: HUDCallbacks;

  private readonly ingameHud: HTMLElement;
  private readonly zoneLabel: HTMLElement;
  private readonly notesToggleBtn: HTMLButtonElement;
  private readonly notesDrawerEl: HTMLElement;
  private readonly storyObjectiveEl: HTMLElement;
  private readonly storyInvEl: HTMLElement;
  private readonly crosshair: HTMLElement;
  private readonly interactBtn: HTMLButtonElement;
  private readonly interactText: HTMLElement;
  private readonly qualityBtn: HTMLButtonElement;
  private readonly muteBtn: HTMLButtonElement;
  private readonly mapBtn: HTMLButtonElement;
  private readonly pauseBtn: HTMLButtonElement;
  private readonly mobileControls: HTMLElement;
  private readonly joyZone: HTMLElement;
  private readonly joyKnob: HTMLElement;
  private readonly touchInteractBtn: HTMLButtonElement;
  private readonly touchFlashBtn: HTMLButtonElement;
  private readonly touchZoomBtn: HTMLButtonElement;
  private readonly touchTurnBtn: HTMLButtonElement;
  private readonly titleScreen: HTMLElement;
  private readonly modalOverlay: HTMLElement;
  private readonly modalCard: HTMLElement;
  private readonly toastEl: HTMLElement;

  private joyPointerId: number | null = null;
  private toastTimer = 0;
  private isModalOpen = false;
  private gameStarted = false;
  private keypadBuffer = '';
  private activeFloorplanState: {
    canvas: HTMLCanvasElement;
    betrayed: boolean;
    redRouteActive: boolean;
    targetHint: TargetZoneHint | null;
  } | null = null;

  constructor(root: HTMLElement, mapData: MCPFreshMapData, callbacks: HUDCallbacks) {
    this.root = root;
    this.mapData = mapData;
    this.callbacks = callbacks;

    this.root.innerHTML = `
      <div class="ingame-hud hidden" id="ingame-hud">
        <div class="hud-top-left" id="hud-top-left">
          <div class="hud-clock">01:44 AM</div>
          <div class="hud-zone" id="hud-zone">入口大堂・海天堂旁</div>
          <button class="hud-notes-btn" id="btn-notes-toggle" type="button">任務 / 筆記 ▾</button>
          <div class="hud-notes-drawer hidden" id="hud-notes-drawer">
            <div id="hud-story-objective" style="color:#EED8A0;">查看入口海天堂旁牆邊《管理處緊急停電通告》</div>
            <div id="hud-story-inv" style="display:flex;flex-wrap:wrap;gap:4px;"></div>
          </div>
        </div>

        <div class="hud-top-right" id="hud-top-right">
          <button class="hud-btn" id="btn-map" type="button">平面圖</button>
          <button class="hud-btn desktop-only active" id="btn-quality" type="button">高畫質</button>
          <button class="hud-btn desktop-only" id="btn-mute" type="button">音效：開</button>
          <button class="hud-btn" id="btn-pause" type="button">選單</button>
        </div>

        <div class="crosshair" id="hud-crosshair"></div>

        <button class="interact-prompt" id="btn-interact" type="button">
          <span class="interact-key">E</span>
          <span id="interact-text">查看平面圖</span>
        </button>

        <div class="mobile-controls" id="mobile-controls">
          <div class="joy-zone" id="joy-zone">
            <span class="joy-jog-arc">慢跑</span>
            <div class="joy-knob" id="joy-knob"></div>
          </div>

          <div class="touch-cluster" id="touch-cluster">
            <button class="circle-btn interact-circle" id="touch-interact" type="button">互動</button>
            <button class="circle-btn active" id="touch-flash" type="button">電筒</button>
            <button class="circle-btn" id="touch-zoom" type="button">放大</button>
            <button class="circle-btn" id="touch-turn" type="button">180°</button>
          </div>
        </div>
      </div>

      <div class="toast-bar" id="hud-toast"></div>

      <div class="title-screen" id="title-screen">
        <div class="title-top-meta">MCP FRESH • TSEUNG KWAN O PO LAM • 01:44 AM</div>

        <div class="title-center">
          <div>
            <h1 class="game-logo-title">尚鮮市場 01:44 AM</h1>
            <div class="game-logo-sub">尚鮮市場・鎖閘夜（生存恐怖解謎）</div>
          </div>

          <nav class="title-menu" aria-label="主選單">
            <button class="menu-link-btn primary" id="btn-start" type="button">開始遊戲</button>
            <button class="menu-link-btn" id="btn-controls" type="button">操作說明</button>
            <button class="menu-link-btn" id="btn-settings" type="button">畫質與靈敏度設定</button>
          </nav>
        </div>

        <div class="title-footer-note">建議佩戴耳機，支援手機直向／橫向及電腦即玩</div>
      </div>

      <div class="overlay-backdrop hidden" id="modal-overlay">
        <div class="modal-card" id="modal-card"></div>
      </div>
    `;

    this.ingameHud = this.root.querySelector('#ingame-hud')!;
    this.zoneLabel = this.root.querySelector('#hud-zone')!;
    this.notesToggleBtn = this.root.querySelector('#btn-notes-toggle')!;
    this.notesDrawerEl = this.root.querySelector('#hud-notes-drawer')!;
    this.storyObjectiveEl = this.root.querySelector('#hud-story-objective')!;
    this.storyInvEl = this.root.querySelector('#hud-story-inv')!;
    this.crosshair = this.root.querySelector('#hud-crosshair')!;
    this.interactBtn = this.root.querySelector('#btn-interact')!;
    this.interactText = this.root.querySelector('#interact-text')!;
    this.qualityBtn = this.root.querySelector('#btn-quality')!;
    this.muteBtn = this.root.querySelector('#btn-mute')!;
    this.mapBtn = this.root.querySelector('#btn-map')!;
    this.pauseBtn = this.root.querySelector('#btn-pause')!;
    this.mobileControls = this.root.querySelector('#mobile-controls')!;
    this.joyZone = this.root.querySelector('#joy-zone')!;
    this.joyKnob = this.root.querySelector('#joy-knob')!;
    this.touchInteractBtn = this.root.querySelector('#touch-interact')!;
    this.touchFlashBtn = this.root.querySelector('#touch-flash')!;
    this.touchZoomBtn = this.root.querySelector('#touch-zoom')!;
    this.touchTurnBtn = this.root.querySelector('#touch-turn')!;
    this.titleScreen = this.root.querySelector('#title-screen')!;
    this.modalOverlay = this.root.querySelector('#modal-overlay')!;
    this.modalCard = this.root.querySelector('#modal-card')!;
    this.toastEl = this.root.querySelector('#hud-toast')!;

    this.detectTouchUI();
    this.bindUIEvents();
  }

  private detectTouchUI(): void {
    const isTouch =
      'ontouchstart' in window ||
      navigator.maxTouchPoints > 0 ||
      window.matchMedia('(pointer: coarse)').matches;
    if (isTouch) {
      this.mobileControls.classList.add('visible');
      this.root.classList.add('has-touch');
    } else {
      this.mobileControls.classList.remove('visible');
      this.root.classList.remove('has-touch');
    }
  }

  private bindUIEvents(): void {
    const topRight = this.root.querySelector<HTMLElement>('#hud-top-right');
    topRight?.addEventListener('mousedown', (e) => e.stopPropagation());
    const cluster = this.root.querySelector<HTMLElement>('#touch-cluster');
    cluster?.addEventListener('pointerdown', (e) => e.stopPropagation());

    this.notesToggleBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
    this.notesToggleBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const collapsed = this.notesDrawerEl.classList.toggle('hidden');
      this.notesToggleBtn.textContent = collapsed ? '任務 / 筆記 ▾' : '任務 / 筆記 ▴';
    });

    // Title screen menu buttons
    this.root.querySelector<HTMLButtonElement>('#btn-start')!.addEventListener('click', () => {
      this.gameStarted = true;
      this.titleScreen.classList.add('hidden');
      this.ingameHud.classList.remove('hidden');
      this.callbacks.onStartGame();
    });

    this.root.querySelector<HTMLButtonElement>('#btn-controls')!.addEventListener('click', () => {
      this.showControlsModal();
    });

    this.root.querySelector<HTMLButtonElement>('#btn-settings')!.addEventListener('click', () => {
      this.showSettingsModal();
    });

    // Top-right in-game HUD buttons
    this.qualityBtn.addEventListener('click', () => {
      const high = this.callbacks.onToggleQuality();
      this.syncQualityLabel(high);
      this.showToast(high ? '高畫質模式（開啟微弱 Bloom）' : '省電模式（DPR 1.0・關閉 Bloom）');
    });

    this.muteBtn.addEventListener('click', () => {
      const muted = this.callbacks.onToggleMute();
      this.syncMuteLabel(muted);
    });

    this.mapBtn.addEventListener('click', () => {
      this.callbacks.onOpenFloorplan();
    });

    this.pauseBtn.addEventListener('click', () => {
      this.showPauseModal();
    });

    this.interactBtn.addEventListener('click', () => {
      this.callbacks.onInteractClick();
    });

    // Mobile bottom-right circular thumb buttons
    this.touchInteractBtn.addEventListener('click', () => {
      this.callbacks.onInteractClick();
    });

    this.touchFlashBtn.addEventListener('click', () => {
      const on = this.callbacks.onToggleFlashlight();
      this.syncFlashlightState(on);
    });

    this.touchZoomBtn.addEventListener('click', () => {
      const zooming = this.callbacks.onToggleZoom();
      this.syncZoomState(zooming);
    });

    this.touchTurnBtn.addEventListener('click', () => {
      this.callbacks.onQuickTurn180();
    });

    // Mobile Virtual Left-Thumb Joystick (push to top rim -> auto brisk jog)
    const updateJoy = (clientX: number, clientY: number) => {
      const rect = this.joyZone.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const maxR = rect.width * 0.38;
      let dx = clientX - cx;
      let dy = clientY - cy;
      const dist = Math.hypot(dx, dy);
      if (dist > maxR) {
        dx = (dx / dist) * maxR;
        dy = (dy / dist) * maxR;
      }
      this.joyKnob.style.transform = `translate(${dx}px, ${dy}px)`;
      const nx = dx / maxR;
      const ny = -dy / maxR;
      const mag = Math.hypot(nx, ny);
      this.joyZone.classList.toggle('jogging', ny >= 0.86 && mag >= 0.88);
      this.callbacks.onJoystickMove(nx, ny);
    };

    this.joyZone.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      this.joyPointerId = e.pointerId;
      try {
        this.joyZone.setPointerCapture(e.pointerId);
      } catch {
        // Ignore synthetic pointer
      }
      updateJoy(e.clientX, e.clientY);
    });

    this.joyZone.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.joyPointerId) return;
      e.stopPropagation();
      updateJoy(e.clientX, e.clientY);
    });

    const resetJoy = (e: PointerEvent) => {
      if (e.pointerId !== this.joyPointerId) return;
      this.joyPointerId = null;
      this.joyKnob.style.transform = 'translate(0px, 0px)';
      this.joyZone.classList.remove('jogging');
      this.callbacks.onJoystickMove(0, 0);
    };
    this.joyZone.addEventListener('pointerup', resetJoy);
    this.joyZone.addEventListener('pointercancel', resetJoy);
  }

  public isGameStarted(): boolean {
    return this.gameStarted;
  }

  public syncQualityLabel(high: boolean): void {
    this.qualityBtn.textContent = high ? '高畫質' : '省電模式';
    this.qualityBtn.classList.toggle('active', high);
  }

  public syncMuteLabel(muted: boolean): void {
    this.muteBtn.textContent = muted ? '靜音中' : '音效：開';
    this.muteBtn.classList.toggle('active', !muted);
  }

  public syncFlashlightState(on: boolean): void {
    this.touchFlashBtn.classList.toggle('active', on);
  }

  public syncZoomState(zooming: boolean): void {
    this.touchZoomBtn.classList.toggle('active', zooming);
    this.crosshair.classList.toggle('zoomed', zooming);
  }

  public setSubtitle(_text: string): void {
    // Bottom narration bar permanently removed for pure horror immersion.
  }

  public updateZoneDisplay(zone: MicroZoneConfig): void {
    this.zoneLabel.textContent = REAL_PLACE_NAMES[zone.id] ?? zone.nameZh;
  }

  public resetJoystick(): void {
    this.joyPointerId = null;
    this.joyKnob.style.transform = 'translate(0px, 0px)';
    this.joyZone.classList.remove('jogging');
    this.callbacks.onJoystickMove(0, 0);
  }

  public updateStoryHud(
    quest: StoryQuestManager,
    onReviewNotice: (id: NoticeId) => void
  ): void {
    this.storyObjectiveEl.textContent = quest.getObjectiveTextZh();
    this.storyInvEl.innerHTML = '';

    for (const itemId of quest.inventory) {
      const chip = document.createElement('span');
      chip.textContent = STORY_ITEM_LABELS[itemId];
      chip.style.cssText =
        'font-size:10.5px;padding:2px 6px;border-radius:4px;background:rgba(24,34,42,0.82);' +
        'color:#D9F0E2;border:1px solid rgba(110,200,150,0.45);';
      this.storyInvEl.appendChild(chip);
    }

    if (quest.scaleCodeRevealed) {
      const codeChip = document.createElement('span');
      codeChip.textContent = `密碼 ${quest.fuseBoxCode}`;
      codeChip.style.cssText =
        'font-size:10.5px;padding:2px 6px;border-radius:4px;background:rgba(70,12,16,0.86);' +
        'color:#FFD6D8;border:1px solid rgba(255,90,98,0.55);font-family:monospace;';
      this.storyInvEl.appendChild(codeChip);
    }

    if (quest.readNotices.size > 0) {
      const lastRead = Array.from(quest.readNotices)[quest.readNotices.size - 1];
      const revBtn = document.createElement('button');
      revBtn.type = 'button';
      revBtn.textContent = `重溫通告 (${quest.readNotices.size})`;
      revBtn.title = STORY_NOTICES[lastRead].titleZh;
      revBtn.style.cssText =
        'font-size:10.5px;padding:2px 7px;border-radius:4px;background:rgba(60,46,24,0.86);' +
        'color:#F5DFAC;border:1px solid rgba(220,180,100,0.5);cursor:pointer;';
      revBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
      revBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        onReviewNotice(lastRead);
      });
      this.storyInvEl.appendChild(revBtn);
    }
  }

  public updateInteractPrompt(
    item: MapInteractableConfig | null,
    customPromptZh: string | null = null
  ): void {
    const label = customPromptZh ?? item?.promptZh ?? null;
    const ready = Boolean(label && !this.isModalOpen && this.gameStarted);
    this.touchInteractBtn.classList.toggle('ready', ready);
    if (ready && label) {
      this.crosshair.classList.add('targeted');
      this.interactText.textContent = label;
      this.interactBtn.classList.add('visible');
    } else {
      this.crosshair.classList.remove('targeted');
      this.interactBtn.classList.remove('visible');
    }
  }

  public showToast(msg: string): void {
    this.toastEl.textContent = msg;
    this.toastEl.classList.add('visible');
    window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => {
      this.toastEl.classList.remove('visible');
    }, 2600);
  }

  public togglePauseModal(): void {
    if (!this.gameStarted) {
      if (this.isModalOpen) this.closeModal();
      return;
    }
    if (this.isModalOpen) {
      this.closeModal();
    } else {
      this.showPauseModal();
    }
  }

  public showPauseModal(): void {
    this.openModal(`
      <div class="title-badge">PAUSED • 01:44 AM</div>
      <h2 class="modal-title">暫停選單</h2>
      <div class="modal-stack">
        <button class="primary-btn" id="btn-close-modal" type="button">返回街市</button>
        <button class="secondary-btn" id="btn-pause-map" type="button">查看官方平面圖</button>
        <button class="secondary-btn" id="btn-pause-settings" type="button">畫質與靈敏度設定</button>
        <button class="secondary-btn" id="btn-pause-controls" type="button">操作說明</button>
        <button class="secondary-btn" id="btn-pause-restart" type="button">重新開始</button>
      </div>
    `);

    this.modalCard.querySelector('#btn-pause-map')?.addEventListener('click', () => {
      this.closeModal();
      this.callbacks.onOpenFloorplan();
    });
    this.modalCard.querySelector('#btn-pause-settings')?.addEventListener('click', () => {
      this.showSettingsModal();
    });
    this.modalCard.querySelector('#btn-pause-controls')?.addEventListener('click', () => {
      this.showControlsModal();
    });
    this.modalCard.querySelector('#btn-pause-restart')?.addEventListener('click', () => {
      window.location.reload();
    });
  }

  public showControlsModal(): void {
    this.openModal(`
      <div class="title-badge">CONTROLS • 雙端操作說明</div>
      <h2 class="modal-title">操作說明</h2>
      <p class="modal-body">
        <strong>手機／平板（支援直向及橫向即玩）：</strong><br/>
        • 左下角虛擬搖桿：移動（推到最頂自動加速慢跑）<br/>
        • 右半屏任意滑動：流暢轉動視角<br/>
        • 右下角圓形掣：【互動】（對準目標亮起）、【電筒】、【放大】睇細字水牌、【180°】瞬間轉頭<br/><br/>
        <strong>電腦瀏覽器：</strong><br/>
        • <strong>WASD</strong> 移動 ／ <strong>Shift</strong> 加速<br/>
        • <strong>滑鼠移動／方向鍵</strong> 轉視角<br/>
        • <strong>E ／ 左鍵</strong> 互動 ／ <strong>F</strong> 手電筒<br/>
        • <strong>Z ／ 右鍵</strong> 放大檢視水牌與貼紙<br/>
        • <strong>Q</strong> 180° 瞬間轉頭 ／ <strong>M</strong> 平面圖 ／ <strong>ESC／P</strong> 暫停選單
      </p>
      <button class="primary-btn" id="btn-close-modal" type="button">返回</button>
    `);
  }

  public showSettingsModal(): void {
    const high = this.callbacks.onGetQuality();
    const muted = this.callbacks.onGetMuted();
    const sens = this.callbacks.onGetSensitivity();

    this.openModal(`
      <div class="title-badge">SETTINGS • 效能與靈敏度</div>
      <h2 class="modal-title">畫質與靈敏度設定</h2>
      <div class="setting-row">
        <span>渲染畫質（Bloom／DPR）</span>
        <button class="hud-btn ${high ? 'active' : ''}" id="set-quality" type="button">${high ? '高畫質' : '省電模式'}</button>
      </div>
      <div class="setting-row">
        <span>環境音效（Web Audio）</span>
        <button class="hud-btn ${!muted ? 'active' : ''}" id="set-mute" type="button">${muted ? '靜音中' : '音效：開'}</button>
      </div>
      <div class="setting-row" style="margin-bottom: 16px;">
        <span>鏡頭靈敏度（<strong id="sens-val">${sens.toFixed(1)}x</strong>）</span>
        <input class="setting-slider" id="set-sens" type="range" min="0.5" max="2.0" step="0.1" value="${sens.toFixed(1)}" />
      </div>
      <button class="primary-btn" id="btn-close-modal" type="button">完成</button>
    `);

    const qBtn = this.modalCard.querySelector<HTMLButtonElement>('#set-quality')!;
    qBtn.addEventListener('click', () => {
      const nextHigh = this.callbacks.onToggleQuality();
      qBtn.textContent = nextHigh ? '高畫質' : '省電模式';
      qBtn.classList.toggle('active', nextHigh);
      this.syncQualityLabel(nextHigh);
    });

    const mBtn = this.modalCard.querySelector<HTMLButtonElement>('#set-mute')!;
    mBtn.addEventListener('click', () => {
      const nextMuted = this.callbacks.onToggleMute();
      mBtn.textContent = nextMuted ? '靜音中' : '音效：開';
      mBtn.classList.toggle('active', !nextMuted);
      this.syncMuteLabel(nextMuted);
    });

    const slider = this.modalCard.querySelector<HTMLInputElement>('#set-sens')!;
    const sensLabel = this.modalCard.querySelector<HTMLElement>('#sens-val')!;
    slider.addEventListener('input', () => {
      const val = parseFloat(slider.value);
      sensLabel.textContent = `${val.toFixed(1)}x`;
      this.callbacks.onSetSensitivity(val);
    });
  }

  public showNoteModal(title: string, body: string, discoveredDigits: Array<string | null>): void {
    const slotsHtml = discoveredDigits
      .map((d) => `<div class="clue-slot">${d ?? '_'}</div>`)
      .join('');
    this.openModal(`
      <div class="title-badge">FIELD OBSERVATION • 01:44 AM</div>
      <h2 class="modal-title">${title}</h2>
      <p class="modal-body">${body}</p>
      <div class="clue-strip">${slotsHtml}</div>
      <button class="primary-btn" id="btn-close-modal" type="button">繼續探索</button>
    `);
  }

  public showFloorplanModal(
    playerX: number,
    playerZ: number,
    betrayed: boolean,
    _hasExitKeycard: boolean,
    redRouteActive: boolean,
    _discoveredDigits: Array<string | null>,
    targetHint: TargetZoneHint | null = null,
    playerYaw = 0
  ): void {
    this.openModal(`
      <div class="title-badge">尚鮮市場・場內實景平面圖</div>
      <canvas class="floorplan-canvas" id="live-floorplan" width="540" height="360"></canvas>
      <p class="modal-body" style="font-size:11.5px;margin:8px 0 10px;line-height:1.5;">
        <span style="display:inline-block;width:9px;height:9px;border-radius:50%;background:#E01824;margin-right:4px;vertical-align:middle;"></span>紅點：閣下實時位置與視線方向
        <span style="margin-left:10px;display:inline-block;width:11px;height:9px;border:1.5px dashed #C88A24;margin-right:4px;vertical-align:middle;"></span>虛線框：${targetHint ? targetHint.labelZh : '調查區域'}
      </p>
      <button class="primary-btn" id="btn-close-modal" type="button">收起平面圖</button>
    `);

    const canvas = this.modalCard.querySelector<HTMLCanvasElement>('#live-floorplan');
    if (canvas) {
      this.activeFloorplanState = { canvas, betrayed, redRouteActive, targetHint };
      this.drawLiveFloorplan(canvas, playerX, playerZ, playerYaw, betrayed, redRouteActive, targetHint, performance.now() * 0.001);
    }
  }

  public updateLiveFloorplan(playerX: number, playerZ: number, playerYaw: number, elapsedSec: number): void {
    if (!this.isModalOpen || !this.activeFloorplanState) return;
    const { canvas, betrayed, redRouteActive, targetHint } = this.activeFloorplanState;
    this.drawLiveFloorplan(canvas, playerX, playerZ, playerYaw, betrayed, redRouteActive, targetHint, elapsedSec);
  }

  public showKeypadModal(breakerOn: boolean, discoveredDigits: Array<string | null>): void {
    this.keypadBuffer = '';
    const hint = discoveredDigits.map((d) => d ?? '_').join(' ');
    this.openModal(`
      <div class="title-badge">EMERGENCY EXIT • 緊急出口</div>
      <h2 class="modal-title">保安電子密碼鎖</h2>
      <p class="modal-body" style="margin-bottom:10px;">
        ${
          breakerOn
            ? `已收集密碼提示：<strong>${hint}</strong>`
            : '<span style="color:#ff6b7a;">未持有「管理處緊急出口鑰匙卡」，亦未恢復供電。</span>'
        }
      </p>
      <div class="keypad-display" id="keypad-display">----</div>
      <div class="keypad-grid" id="keypad-grid">
        ${['1', '2', '3', '4', '5', '6', '7', '8', '9', '清除', '0', '確認']
          .map((k) => `<button class="keypad-key" data-key="${k}" type="button">${k}</button>`)
          .join('')}
      </div>
      <button class="primary-btn" id="btn-close-modal" type="button">返回</button>
    `);

    const disp = this.modalCard.querySelector<HTMLElement>('#keypad-display')!;
    this.modalCard.querySelectorAll<HTMLButtonElement>('.keypad-key').forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.dataset.key!;
        if (key === '清除') {
          this.keypadBuffer = '';
        } else if (key === '確認') {
          const res = this.callbacks.onKeypadSubmit(this.keypadBuffer);
          if (res.ok) {
            this.showEndingModal(false);
            return;
          }
          this.showToast(res.message);
          this.keypadBuffer = '';
        } else if (this.keypadBuffer.length < 4) {
          this.keypadBuffer += key;
        }
        disp.textContent = this.keypadBuffer.padEnd(4, '-');
      });
    });
  }

  public showEndingModal(lookedBackDuringEscape = false): void {
    this.openModal(`
      <div class="title-badge" style="color:#c8e2ff;">05:44 AM • PO LAM DAWN</div>
      <h2 class="modal-title">清晨寶琳微光・成功逃離尚鮮市場</h2>
      <p class="modal-body">
        你用力推開西南角緊急出口防盜門，清晨寶琳淡藍色微光灑入濕冷走廊，遠處傳嚟頭班巴士引擎聲。<br/><br/>
        ${
          lookedBackDuringEscape
            ? '最後一盞燈熄滅前，身後空無一物——只有走廊地磚留下一串濕透嘅水靴腳印，停喺距離你兩米嘅位置。'
            : '你全程忍住無回頭，背後慢半拍嘅水靴腳步聲喺鐵門合上一刻徹底靜止。'
        }
        <br/><br/>
        手錶終於唔再定格喺 <strong>01:44 AM</strong>。
      </p>
      <button class="primary-btn" id="btn-restart" type="button">再次進入尚鮮市場</button>
    `);
    this.modalCard.querySelector<HTMLButtonElement>('#btn-restart')?.addEventListener('click', () => {
      window.location.reload();
    });
  }

  private drawLiveFloorplan(
    canvas: HTMLCanvasElement,
    px: number,
    pz: number,
    playerYaw: number,
    _betrayed: boolean,
    redRouteActive: boolean,
    targetHint: TargetZoneHint | null = null,
    elapsedSec = 0
  ): void {
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const W = canvas.width;
    const H = canvas.height;
    const sx = W / this.mapData.meta.dimensions.width;
    const sz = H / this.mapData.meta.dimensions.depth;

    // Dark moody architectural blueprint parchment
    ctx.fillStyle = '#181E24';
    ctx.fillRect(0, 0, W, H);

    // Subtle corridor grid
    ctx.strokeStyle = 'rgba(180,205,220,0.06)';
    ctx.lineWidth = 1;
    for (let x = 0; x <= W; x += 27) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke();
    }
    for (let y = 0; y <= H; y += 27) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke();
    }

    // Draw all solid architectural stall blocks
    ctx.fillStyle = '#333D47';
    ctx.strokeStyle = '#536270';
    ctx.lineWidth = 1;
    for (const blk of this.mapData.blocks) {
      const b = blk.bounds;
      ctx.fillRect(b.minX * sx, b.minZ * sz, (b.maxX - b.minX) * sx, (b.maxZ - b.minZ) * sz);
      ctx.strokeRect(b.minX * sx, b.minZ * sz, (b.maxX - b.minX) * sx, (b.maxZ - b.minZ) * sz);
    }

    // All 15 Real Stall & Room Labels mapped directly to actual 3D world coordinates (x, z)
    const realStallLabels: Array<{ name: string; x: number; z: number; color?: string }> = [
      { name: '入口大門', x: 31.8, z: 5.0, color: '#9AD4F5' },
      { name: '海天堂', x: 28.4, z: 3.1 },
      { name: '新盈菜檔', x: 17.5, z: 6.4 },
      { name: '明富凍肉', x: 20.6, z: 12.2 },
      { name: '以琳', x: 18.6, z: 10.6 },
      { name: '汕頭獅頭鵝', x: 25.4, z: 13.8, color: '#F0C088' },
      { name: '友誠興', x: 11.4, z: 13.6, color: '#F29BB2' },
      { name: '同興鮮肉', x: 6.8, z: 12.6, color: '#F29BB2' },
      { name: '海鮮魚檔', x: 6.4, z: 10.2, color: '#8ED4E8' },
      { name: '誠信鮮菓', x: 8.6, z: 7.4, color: '#E8D27A' },
      { name: '德生中西藥行', x: 3.2, z: 5.2 },
      { name: '洗手間', x: 13.8, z: 19.2, color: '#E8C880' },
      { name: '管理處', x: 10.6, z: 22.8, color: '#A8E6CF' },
      { name: '冷氣機房', x: 16.4, z: 22.8, color: '#8BE2C6' },
      { name: '緊急出口', x: 2.2, z: 21.8, color: '#45E084' },
    ];

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 10px "Noto Sans TC", sans-serif';
    for (const s of realStallLabels) {
      const lx = Math.max(24, Math.min(W - 24, s.x * sx));
      const ly = Math.max(12, Math.min(H - 12, s.z * sz));
      ctx.fillStyle = 'rgba(10,14,18,0.72)';
      const tw = ctx.measureText(s.name).width + 8;
      ctx.fillRect(lx - tw / 2, ly - 7.5, tw, 15);
      ctx.fillStyle = s.color ?? '#DCE4EC';
      ctx.fillText(s.name, lx, ly);
    }

    // Dashed amber/teal investigation target outline (distinct from player red dot!)
    if (targetHint) {
      const tx = targetHint.x * sx;
      const tz = targetHint.z * sz;
      ctx.save();
      ctx.setLineDash([5, 4]);
      ctx.strokeStyle = '#E0A438';
      ctx.fillStyle = 'rgba(224, 164, 56, 0.14)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(tx, tz, 24, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // Emergency Exit Green Marker + optional Red Escape Route
    if (redRouteActive) {
      ctx.strokeStyle = 'rgba(224, 24, 36, 0.78)';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(16.4 * sx, 20.6 * sz);
      ctx.lineTo(2.4 * sx, 20.6 * sz);
      ctx.lineTo(1.2 * sx, 21.8 * sz);
      ctx.stroke();
    }

    // LIVE Player Position: White FOV Directional Wedge + Pulsing Crimson Red Dot!
    const plX = px * sx;
    const plZ = pz * sz;
    // In Three.js PlayerController, forward vector is (-sin(yaw), -cos(yaw))
    const fwdAngle = Math.atan2(-Math.cos(playerYaw), -Math.sin(playerYaw));
    ctx.save();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.28)';
    ctx.beginPath();
    ctx.moveTo(plX, plZ);
    ctx.arc(plX, plZ, 26, fwdAngle - 0.44, fwdAngle + 0.44);
    ctx.closePath();
    ctx.fill();

    // Pulsing outer red halo
    const pulse = 8 + Math.sin(elapsedSec * 5.0) * 2.5;
    ctx.fillStyle = 'rgba(235, 32, 46, 0.32)';
    ctx.beginPath();
    ctx.arc(plX, plZ, pulse, 0, Math.PI * 2);
    ctx.fill();

    // Solid crimson live player dot with crisp white rim
    ctx.fillStyle = '#FF2233';
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(plX, plZ, 5.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  private openModal(html: string): void {
    this.isModalOpen = true;
    this.modalCard.innerHTML = html;
    this.modalOverlay.classList.remove('hidden');
    this.callbacks.onModalStateChange(true);

    const closeBtn = this.modalCard.querySelector<HTMLButtonElement>('#btn-close-modal');
    closeBtn?.addEventListener('click', () => this.closeModal());
  }

  public closeModal(): void {
    if (!this.isModalOpen) return;
    this.isModalOpen = false;
    this.activeFloorplanState = null;
    this.modalOverlay.classList.add('hidden');
    this.callbacks.onModalStateChange(false);
  }

  public isOverlayOpen(): boolean {
    return this.isModalOpen || !this.gameStarted;
  }
}
