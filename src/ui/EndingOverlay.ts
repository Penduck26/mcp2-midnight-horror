import type { StoryQuestManager } from '../story/StoryQuestManager';

/**
 * Cinematic Tragic-Twist Ending Screen (`EndingOverlay`) for《01:44 AM 尚鮮市場・鎖閘夜》.
 */
export class EndingOverlay {
  public isOpen = false;
  private readonly quest: StoryQuestManager;
  private readonly overlayEl: HTMLDivElement | null = null;
  private readonly statsEl: HTMLDivElement | null = null;

  constructor(quest: StoryQuestManager, hostRoot: HTMLElement | null = null, onReplay?: () => void) {
    this.quest = quest;
    if (typeof document !== 'undefined' && hostRoot) {
      const ov = document.createElement('div');
      ov.id = 'story-ending-overlay';
      ov.style.cssText =
        'position:fixed;inset:0;z-index:60;display:none;flex-direction:column;align-items:center;justify-content:center;' +
        'padding:28px 24px;background:rgba(2,4,6,0.96);color:#EAE4D8;text-align:center;gap:20px;pointer-events:auto;';

      const tag = document.createElement('div');
      tag.textContent = '01:44 AM  尚鮮市場・鎖閘夜';
      tag.style.cssText = 'font-size:13px;letter-spacing:0.22em;color:#C4383E;font-weight:700;';

      const story = document.createElement('div');
      story.style.cssText =
        'max-width:360px;font-size:16px;line-height:1.88;color:#E2DCD0;text-align:left;' +
        'border-left:3px solid #962228;padding-left:14px;';
      story.textContent =
        '翌日消防員喺反鎖嘅機房外，只搵到一個插齊三條 Fuse 嘅總電箱、一隻停喺 01:44 嘅舊女裝手錶，同一條濕透嘅女士頸巾……\n\n' +
        '你衝入暴雨街頭摸一摸頸，先發覺上面仲凍冰冰。';

      const stats = document.createElement('div');
      stats.style.cssText = 'font-size:13px;color:#9BA6B0;font-family:monospace;';

      const replayBtn = document.createElement('button');
      replayBtn.textContent = '重新遊玩';
      replayBtn.style.cssText =
        'margin-top:8px;background:#8E1A22;color:#FFF;border:1px solid rgba(255,220,210,0.45);' +
        'border-radius:10px;padding:12px 28px;font-size:15px;font-weight:700;cursor:pointer;';
      replayBtn.addEventListener('click', () => {
        this.close();
        onReplay?.();
      });

      ov.append(tag, story, stats, replayBtn);
      hostRoot.appendChild(ov);
      this.overlayEl = ov;
      this.statsEl = stats;
    }
  }

  public open(): void {
    this.isOpen = true;
    this.quest.setUiLock('ending_overlay', true);
    const secs = this.quest.getElapsedSeconds();
    const mins = Math.floor(secs / 60);
    const rem = secs % 60;
    if (this.statsEl) {
      this.statsEl.textContent = `通關時間：${mins} 分 ${String(rem).padStart(2, '0')} 秒 ｜ 已閱讀通告：${this.quest.readNotices.size}/4`;
    }
    if (this.overlayEl) this.overlayEl.style.display = 'flex';
  }

  public close(): void {
    if (!this.isOpen) return;
    this.isOpen = false;
    if (this.overlayEl) this.overlayEl.style.display = 'none';
    this.quest.setUiLock('ending_overlay', false);
  }
}
