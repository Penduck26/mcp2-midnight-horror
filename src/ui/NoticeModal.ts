import { STORY_NOTICES, type NoticeId, type StoryQuestManager } from '../story/StoryQuestManager';

/**
 * Authentic Hong Kong Wet-Market Document / Notice Reader (`NoticeModal`):
 * - Supports 4 authentic tactile styles: laminated printed notice, soaked red-ink handwritten note,
 *   damp thermal receipt slip, and soaked wholesale stall invoice.
 * - Strictly manages `UI_LOCK` and fires `quest.markNoticeClosed(noticeId)` on close for Phase B hooks!
 */
export class NoticeModal {
  public isOpen = false;
  public activeNoticeId: NoticeId | null = null;

  private readonly quest: StoryQuestManager;
  private readonly overlayEl: HTMLDivElement | null = null;
  private readonly cardEl: HTMLDivElement | null = null;
  private readonly titleEl: HTMLDivElement | null = null;
  private readonly subEl: HTMLDivElement | null = null;
  private readonly bodyEl: HTMLDivElement | null = null;
  private onCloseCb: (() => void) | null = null;

  constructor(quest: StoryQuestManager, hostRoot: HTMLElement | null = null) {
    this.quest = quest;
    if (typeof document !== 'undefined' && hostRoot) {
      const ov = document.createElement('div');
      ov.id = 'story-notice-overlay';
      ov.style.cssText =
        'position:fixed;inset:0;z-index:48;display:none;align-items:center;justify-content:center;padding:18px;' +
        'background:rgba(4,7,11,0.72);backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px);pointer-events:auto;';

      const card = document.createElement('div');
      card.style.cssText =
        'width:100%;max-width:360px;max-height:82vh;overflow-y:auto;border-radius:10px;padding:22px 20px;' +
        'box-shadow:0 18px 48px rgba(0,0,0,0.75);display:flex;flex-direction:column;gap:12px;';

      const title = document.createElement('div');
      title.style.cssText = 'font-size:19px;font-weight:800;letter-spacing:0.04em;line-height:1.3;';
      const sub = document.createElement('div');
      sub.style.cssText = 'font-size:12px;opacity:0.78;border-bottom:1px solid rgba(0,0,0,0.2);padding-bottom:8px;';
      const body = document.createElement('div');
      body.style.cssText = 'font-size:15px;line-height:1.72;white-space:pre-line;';

      const closeBtn = document.createElement('button');
      closeBtn.textContent = '收起通告 ✕';
      closeBtn.style.cssText =
        'margin-top:8px;align-self:flex-end;background:#1A1F26;color:#F2EDE4;border:1px solid rgba(255,255,255,0.24);' +
        'border-radius:8px;padding:9px 18px;font-size:14px;font-weight:700;cursor:pointer;';
      closeBtn.addEventListener('click', () => this.close());

      card.append(title, sub, body, closeBtn);
      ov.appendChild(card);
      hostRoot.appendChild(ov);

      this.overlayEl = ov;
      this.cardEl = card;
      this.titleEl = title;
      this.subEl = sub;
      this.bodyEl = body;
    }
  }

  public open(noticeId: NoticeId, onClose?: () => void): void {
    const data = STORY_NOTICES[noticeId];
    this.activeNoticeId = noticeId;
    this.isOpen = true;
    this.onCloseCb = onClose ?? null;
    this.quest.setUiLock('notice_modal', true);
    if (typeof document !== 'undefined') document.body.classList.add('modal-ui-active');

    if (this.overlayEl && this.cardEl && this.titleEl && this.subEl && this.bodyEl) {
      this.titleEl.textContent = data.titleZh;
      this.subEl.textContent = data.subtitleZh;
      this.bodyEl.textContent = data.bodyZh;

      if (data.style === 'laminated_notice') {
        this.cardEl.style.background = 'linear-gradient(180deg,#EAE4D5 0%,#DCD4C2 100%)';
        this.cardEl.style.color = '#1B1D1F';
        this.cardEl.style.border = '3px solid #962228';
      } else if (data.style === 'soaked_handwritten') {
        this.cardEl.style.background = 'linear-gradient(180deg,#E5D9BE 0%,#CFC0A0 100%)';
        this.cardEl.style.color = '#6B1218';
        this.cardEl.style.border = '2px dashed #6B1218';
      } else if (data.style === 'thermal_receipt') {
        this.cardEl.style.background = 'linear-gradient(180deg,#DDE0DE 0%,#C5CCC8 100%)';
        this.cardEl.style.color = '#1E2426';
        this.cardEl.style.border = '1px solid #6E7678';
      } else {
        this.cardEl.style.background = 'linear-gradient(180deg,#DDD2BC 0%,#C8BA9E 100%)';
        this.cardEl.style.color = '#221C16';
        this.cardEl.style.border = '2px solid #5A3A28';
      }
      this.overlayEl.style.display = 'flex';
    }
  }

  public close(): void {
    if (!this.isOpen) return;
    const closedId = this.activeNoticeId;
    this.isOpen = false;
    this.activeNoticeId = null;
    if (this.overlayEl) this.overlayEl.style.display = 'none';
    this.quest.setUiLock('notice_modal', false);
    if (typeof document !== 'undefined') document.body.classList.remove('modal-ui-active');
    if (closedId) {
      this.quest.markNoticeClosed(closedId);
    }
    const cb = this.onCloseCb;
    this.onCloseCb = null;
    cb?.();
  }
}
