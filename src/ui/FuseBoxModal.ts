import type { StoryQuestManager } from '../story/StoryQuestManager';

/**
 * Industrial Plant Room Fuse Box Touch Panel (`FuseBoxModal`):
 * 1. 4-digit mechanical dial tumbler (`1114`) pops open the steel safety cover
 * 2. Tap to snap in `Fuse A`, `Fuse B`, and `Fuse C` (with electric arc flash feedback)
 * 3. Pull down the heavy red master lever to unlock `Zone 6 EXIT` (`story:fuse_lever_pulled`)
 */
export class FuseBoxModal {
  public isOpen = false;
  private digits = [0, 0, 0, 0];

  private readonly quest: StoryQuestManager;
  private readonly overlayEl: HTMLDivElement | null = null;
  private readonly statusEl: HTMLDivElement | null = null;
  private readonly dialEls: HTMLButtonElement[] = [];
  private readonly fuseSectionEl: HTMLDivElement | null = null;
  private readonly fuseBtns = new Map<'fuse_a' | 'fuse_b' | 'fuse_c', HTMLButtonElement>();
  private readonly leverBtn: HTMLButtonElement | null = null;
  private onUnlockSuccessCb: (() => void) | null = null;

  constructor(quest: StoryQuestManager, hostRoot: HTMLElement | null = null) {
    this.quest = quest;
    if (typeof document !== 'undefined' && hostRoot) {
      const ov = document.createElement('div');
      ov.id = 'story-fusebox-overlay';
      ov.style.cssText =
        'position:fixed;inset:0;z-index:48;display:none;align-items:center;justify-content:center;padding:16px;' +
        'background:rgba(4,7,11,0.78);backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px);pointer-events:auto;';

      const panel = document.createElement('div');
      panel.style.cssText =
        'width:100%;max-width:360px;background:linear-gradient(180deg,#242A30 0%,#161A1E 100%);' +
        'border:2px solid #58626B;border-radius:12px;padding:18px;color:#ECE8DF;' +
        'box-shadow:0 20px 52px rgba(0,0,0,0.85);display:flex;flex-direction:column;gap:14px;';

      const header = document.createElement('div');
      header.style.cssText = 'display:flex;justify-content:space-between;align-items:center;';
      const title = document.createElement('div');
      title.textContent = 'PLANT ROOM 機房總電箱';
      title.style.cssText = 'font-size:16px;font-weight:800;letter-spacing:0.06em;color:#D8B86A;';
      const closeBtn = document.createElement('button');
      closeBtn.textContent = '✕';
      closeBtn.style.cssText =
        'background:#2E353D;color:#EEE;border:1px solid #58626B;border-radius:8px;padding:6px 12px;font-size:14px;cursor:pointer;';
      closeBtn.addEventListener('click', () => this.close());
      header.append(title, closeBtn);

      const status = document.createElement('div');
      status.style.cssText =
        'font-size:13px;background:#0D1115;border:1px solid #343C44;border-radius:8px;padding:8px 10px;color:#B8C6D0;';

      // Step 1: 4 Mechanical Tumbler Dials
      const dialRow = document.createElement('div');
      dialRow.style.cssText = 'display:flex;justify-content:center;gap:10px;align-items:center;';
      for (let i = 0; i < 4; i++) {
        const dBtn = document.createElement('button');
        dBtn.textContent = '0';
        dBtn.style.cssText =
          'width:56px;height:66px;font-family:monospace;font-size:28px;font-weight:800;' +
          'background:#0B0E12;color:#FF4A42;border:2px solid #48525C;border-radius:8px;cursor:pointer;';
        dBtn.addEventListener('click', () => {
          this.digits[i] = (this.digits[i] + 1) % 10;
          dBtn.textContent = String(this.digits[i]);
        });
        this.dialEls.push(dBtn);
        dialRow.appendChild(dBtn);
      }

      const verifyBtn = document.createElement('button');
      verifyBtn.textContent = '解鎖保護蓋';
      verifyBtn.style.cssText =
        'background:#2B5A7A;color:#FFF;border:1px solid #5A98C0;border-radius:8px;padding:9px;font-size:14px;font-weight:700;cursor:pointer;';
      verifyBtn.addEventListener('click', () => {
        const code = this.digits.join('');
        if (this.quest.submitFuseBoxCode(code)) {
          this.syncUi('保護蓋已彈開！請逐一啪入 Fuse A / B / C 並下拉紅色主閘！');
        } else {
          this.syncUi(`密碼「${code}」錯誤！提示：去「友誠興鮮肉檔」將重盤放上電子磅。`);
        }
      });

      // Step 2: 3 High-Voltage Fuse Slots + Red Master Lever
      const fuseSec = document.createElement('div');
      fuseSec.style.cssText = 'display:flex;flex-direction:column;gap:10px;border-top:1px solid #343C44;padding-top:12px;';

      const slotsRow = document.createElement('div');
      slotsRow.style.cssText = 'display:grid;grid-template-columns:repeat(3,1fr);gap:8px;';
      (['fuse_a', 'fuse_b', 'fuse_c'] as const).forEach((fid, idx) => {
        const btn = document.createElement('button');
        btn.style.cssText =
          'padding:12px 6px;border-radius:8px;font-size:13px;font-weight:700;cursor:pointer;border:2px solid #48525C;';
        btn.addEventListener('click', () => {
          if (!this.quest.fuseBoxUnlocked) {
            this.syncUi('請先輸入 4 位密碼解鎖保護蓋！');
            return;
          }
          if (!this.quest.inventory.has(fid)) {
            this.syncUi(`你身上仲未搵到 Fuse ${['A', 'B', 'C'][idx]}！`);
            return;
          }
          this.quest.installFuse(fid);
          this.syncUi(`「啪！」Fuse ${['A', 'B', 'C'][idx]} 已插入（閃出藍色電弧火花）！`);
        });
        this.fuseBtns.set(fid, btn);
        slotsRow.appendChild(btn);
      });

      const lever = document.createElement('button');
      lever.textContent = '下拉紅色主電閘（解鎖 EXIT 緊急出口）';
      lever.style.cssText =
        'background:#9A1820;color:#FFF;border:2px solid #E8646C;border-radius:10px;padding:12px;font-size:15px;font-weight:800;cursor:pointer;';
      lever.addEventListener('click', () => {
        if (this.quest.pullMainLever()) {
          this.syncUi('「轟！」總電掣已拉下！西南角 EXIT 緊急出口紅燈轉綠，即刻逃走！');
          this.onUnlockSuccessCb?.();
          setTimeout(() => this.close(), 950);
        } else {
          this.syncUi('必須先解鎖保護蓋並插齊全部 3 條 Fuse (A/B/C) 先可以拉掣！');
        }
      });

      fuseSec.append(slotsRow, lever);
      panel.append(header, status, dialRow, verifyBtn, fuseSec);
      ov.appendChild(panel);
      hostRoot.appendChild(ov);

      this.overlayEl = ov;
      this.statusEl = status;
      this.fuseSectionEl = fuseSec;
      this.leverBtn = lever;
    }
  }

  private syncUi(msg?: string): void {
    if (this.statusEl) {
      if (msg) {
        this.statusEl.textContent = msg;
      } else if (!this.quest.fuseBoxUnlocked) {
        this.statusEl.textContent = this.quest.scaleCodeRevealed
          ? '已取得電子磅密碼提示：1114。請撥動數字輪並按解鎖。'
          : '請撥動 4 位機械數字輪輸入機房密碼。';
      } else {
        this.statusEl.textContent = '保護蓋已開：請插齊 3 條保險絲再拉下紅色主閘！';
      }
    }
    if (this.fuseSectionEl) {
      this.fuseSectionEl.style.opacity = this.quest.fuseBoxUnlocked ? '1' : '0.45';
    }
    (['fuse_a', 'fuse_b', 'fuse_c'] as const).forEach((fid, idx) => {
      const btn = this.fuseBtns.get(fid);
      if (!btn) return;
      const letter = ['A', 'B', 'C'][idx];
      if (this.quest.installedFuses.has(fid)) {
        btn.textContent = `Fuse ${letter}\n✓ 已安裝`;
        btn.style.background = '#1A5238';
        btn.style.color = '#A6FFD0';
        btn.style.borderColor = '#34D88A';
      } else if (this.quest.inventory.has(fid)) {
        btn.textContent = `插入\nFuse ${letter}`;
        btn.style.background = '#6C4A18';
        btn.style.color = '#FFE8B0';
        btn.style.borderColor = '#E0A838';
      } else {
        btn.textContent = `Fuse ${letter}\n(未尋獲)`;
        btn.style.background = '#1C2026';
        btn.style.color = '#707880';
        btn.style.borderColor = '#384048';
      }
    });
    if (this.leverBtn) {
      const ready =
        this.quest.fuseBoxUnlocked &&
        this.quest.installedFuses.size === 3 &&
        !this.quest.mainLeverPulled;
      this.leverBtn.style.opacity = ready ? '1' : '0.5';
    }
  }

  public open(onUnlockSuccess?: () => void): void {
    this.isOpen = true;
    this.onUnlockSuccessCb = onUnlockSuccess ?? null;
    this.quest.setUiLock('fusebox_modal', true);
    if (typeof document !== 'undefined') document.body.classList.add('modal-ui-active');
    this.syncUi();
    if (this.overlayEl) this.overlayEl.style.display = 'flex';
  }

  public close(): void {
    if (!this.isOpen) return;
    this.isOpen = false;
    if (this.overlayEl) this.overlayEl.style.display = 'none';
    this.quest.setUiLock('fusebox_modal', false);
    if (typeof document !== 'undefined') document.body.classList.remove('modal-ui-active');
  }
}
