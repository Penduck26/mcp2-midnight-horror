export type StoryAct =
  | 'ACT1_NOTICE'
  | 'ACT2_OFFICE'
  | 'ACT3_BUTCHER'
  | 'ACT4_ALLEY'
  | 'ACT5_FUSEBOX'
  | 'ACT6_ESCAPE'
  | 'ENDING';

export type NoticeId =
  | 'notice_1_emergency'
  | 'notice_2_ah_sze_note'
  | 'notice_3_butcher_slip'
  | 'notice_4_truth_invoice';

export type StoryItemId =
  | 'office_key'
  | 'fuse_a'
  | 'fuse_b'
  | 'fuse_c'
  | 'watch_0144';

export type StoryEventType =
  | 'story:notice_closed'
  | 'story:item_acquired'
  | 'story:act_changed'
  | 'story:fuse_lever_pulled'
  | 'story:ui_lock_changed';

export interface StoryNoticeContent {
  id: NoticeId;
  style: 'laminated_notice' | 'soaked_handwritten' | 'thermal_receipt' | 'soaked_invoice';
  titleZh: string;
  subtitleZh: string;
  bodyZh: string;
}

export interface TargetZoneHint {
  zoneId: string;
  labelZh: string;
  x: number;
  z: number;
}

export const STORY_NOTICES: Record<NoticeId, StoryNoticeContent> = {
  notice_1_emergency: {
    id: 'notice_1_emergency',
    style: 'laminated_notice',
    titleZh: '管理處緊急停電通告',
    subtitleZh: '尚鮮市場管理處 ・ 2024年11月14日（黑色暴雨警告）',
    bodyZh:
      '因黑色暴雨引致機房嚴重滲水，為防短路起火，工程部已拆走【3 條主保險絲 Fuse A / B / C】並自動落鎖所有大閘及緊急出口。\n\n' +
      '如值班職員需進入「Zone 6 管理處」領取【Fuse A】，管理處後備銀匙已用透明封箱膠紙貼於「Zone 2 新盈菜檔」側邊【倒轉擺放的紅色膠水桶底部】。\n\n' +
      '切勿獨留場內。所有捲閘將於 01:30 全面上鎖。',
  },
  notice_2_ah_sze_note: {
    id: 'notice_2_ah_sze_note',
    style: 'soaked_handwritten',
    titleZh: '壓喺枱面嘅濕透便條（狂草紅筆）',
    subtitleZh: '字跡急促顫抖 ・ 紙邊被雨水浸爛',
    bodyZh:
      '「死保安早走反鎖晒大閘！拍極玻璃都冇人應……我唔可以留低屋企批萬幾蚊貨浸壞。\n\n' +
      '我啱啱搵到管理處條 Fuse A。另一條【Fuse B】收咗喺【Zone 4 友誠興鮮肉檔】砧板隔籬個封箱發泡膠箱入面。\n\n' +
      '機房總電箱個 4 位密碼我唔記得寫去邊，但我記得師傅講過——只要將隔籬個【不鏽鋼重盤放上友誠興電子磅】，個紅字錶盤就會自己跳出嚟！」',
  },
  notice_3_butcher_slip: {
    id: 'notice_3_butcher_slip',
    style: 'thermal_receipt',
    titleZh: '箱蓋內側濕透貨單',
    subtitleZh: '尚鮮鮮肉批發 ・ 2024-11-14 01:39',
    bodyZh:
      '【手寫補充字跡】\n' +
      '「仲爭最後一條【Fuse C】……頭先我跑去【Zone 5 誠信鮮菓】後面條水靴雜貨暗巷，唔小心喺把鋁梯邊滑親，腳扭傷企唔起身。\n\n' +
      '裝住 Fuse C 嘅舊生鏽金屬電工盒跌咗喺【鋁梯底】……好凍，隻錶好似唔識行，燈又係咁閃……」',
  },
  notice_4_truth_invoice: {
    id: 'notice_4_truth_invoice',
    style: 'soaked_invoice',
    titleZh: '阿詩濕透嘅檔口貨單與解僱警告',
    subtitleZh: '收貨人：陳詩敏（24歲） ・ 尚鮮市場 M24 檔',
    bodyZh:
      '【批發欠單】急凍及鮮貨總計：HK$14,800（逾期即終止租約）\n' +
      '【醫院覆診通知】母親手術覆診費待繳\n\n' +
      '背面鉛筆微弱字跡：\n' +
      '「外判保安鎖死咗全部門，電話冇訊號。我一定要插齊 Fuse A、B、C 去【Zone 6 機房 PLANT ROOM】拉返起總電掣，推開 EXIT 走出去……\n' +
      '錶針停咗喺 01:44 AM。有冇人聽到我嗌救命……」',
  },
};

export const STORY_ITEM_LABELS: Record<StoryItemId, string> = {
  office_key: '管理處銀匙',
  fuse_a: 'Fuse A (60A)',
  fuse_b: 'Fuse B (60A)',
  fuse_c: 'Fuse C (60A)',
  watch_0144: '01:44 停格手錶',
};

type Listener = (payload: Record<string, unknown>) => void;

/**
 * Deterministic 5-Act Tragic Survival-Horror Quest State Machine
 * for《01:44 AM 尚鮮市場・鎖閘夜》 (Protagonist: 24-year-old Ah Sze).
 * Exposes standard event hooks (`story:notice_closed`, `story:item_acquired`,
 * `story:act_changed`, `story:fuse_lever_pulled`, `story:ui_lock_changed`)
 * for zero-modification Phase B horror audio/director integration.
 */
export class StoryQuestManager {
  public act: StoryAct = 'ACT1_NOTICE';
  public readonly inventory = new Set<StoryItemId>();
  public readonly readNotices = new Set<NoticeId>();
  public scaleCodeRevealed = false;
  public readonly fuseBoxCode = '1114';
  public fuseBoxUnlocked = false;
  public readonly installedFuses = new Set<'fuse_a' | 'fuse_b' | 'fuse_c'>();
  public mainLeverPulled = false;
  public startedAtMs = Date.now();
  public completedAtMs: number | null = null;

  private uiLocks = new Set<string>();
  private readonly listeners = new Map<StoryEventType, Set<Listener>>();

  public on(event: StoryEventType, fn: Listener): () => void {
    const set = this.listeners.get(event) ?? new Set<Listener>();
    set.add(fn);
    this.listeners.set(event, set);
    return () => set.delete(fn);
  }

  private emit(event: StoryEventType, payload: Record<string, unknown>): void {
    const set = this.listeners.get(event);
    if (!set) return;
    for (const fn of set) {
      fn(payload);
    }
  }

  public isUiLocked(): boolean {
    return this.uiLocks.size > 0;
  }

  public setUiLock(source: string, locked: boolean): void {
    const prev = this.isUiLocked();
    if (locked) {
      this.uiLocks.add(source);
    } else {
      this.uiLocks.delete(source);
    }
    const next = this.isUiLocked();
    if (prev !== next) {
      this.emit('story:ui_lock_changed', { locked: next, source });
    }
  }

  private advanceAct(next: StoryAct): void {
    const order: StoryAct[] = [
      'ACT1_NOTICE',
      'ACT2_OFFICE',
      'ACT3_BUTCHER',
      'ACT4_ALLEY',
      'ACT5_FUSEBOX',
      'ACT6_ESCAPE',
      'ENDING',
    ];
    if (order.indexOf(next) > order.indexOf(this.act)) {
      const from = this.act;
      this.act = next;
      this.emit('story:act_changed', { from, to: next });
    }
  }

  public acquireItem(itemId: StoryItemId): boolean {
    if (this.inventory.has(itemId)) return false;
    this.inventory.add(itemId);
    this.emit('story:item_acquired', { itemId, labelZh: STORY_ITEM_LABELS[itemId] });

    if (itemId === 'office_key') this.advanceAct('ACT2_OFFICE');
    if (itemId === 'fuse_a') this.advanceAct('ACT3_BUTCHER');
    if (itemId === 'fuse_b') this.advanceAct('ACT4_ALLEY');
    if (itemId === 'fuse_c' && this.hasAllFuses()) this.advanceAct('ACT5_FUSEBOX');
    return true;
  }

  public markNoticeClosed(noticeId: NoticeId): void {
    this.readNotices.add(noticeId);
    this.emit('story:notice_closed', { noticeId, act: this.act });
  }

  public revealScaleCode(): void {
    this.scaleCodeRevealed = true;
  }

  public hasAllFuses(): boolean {
    return (
      this.inventory.has('fuse_a') &&
      this.inventory.has('fuse_b') &&
      this.inventory.has('fuse_c')
    );
  }

  public submitFuseBoxCode(code: string): boolean {
    if (code.trim() === this.fuseBoxCode) {
      this.fuseBoxUnlocked = true;
      return true;
    }
    return false;
  }

  public installFuse(fuseId: 'fuse_a' | 'fuse_b' | 'fuse_c'): boolean {
    if (!this.fuseBoxUnlocked) return false;
    if (!this.inventory.has(fuseId)) return false;
    this.installedFuses.add(fuseId);
    return true;
  }

  public pullMainLever(): boolean {
    if (!this.fuseBoxUnlocked) return false;
    if (
      !this.installedFuses.has('fuse_a') ||
      !this.installedFuses.has('fuse_b') ||
      !this.installedFuses.has('fuse_c')
    ) {
      return false;
    }
    if (!this.mainLeverPulled) {
      this.mainLeverPulled = true;
      this.advanceAct('ACT6_ESCAPE');
      this.emit('story:fuse_lever_pulled', { unlocked: true });
    }
    return true;
  }

  public triggerEscapeEnding(): boolean {
    if (!this.mainLeverPulled) return false;
    this.completedAtMs = Date.now();
    this.advanceAct('ENDING');
    return true;
  }

  public getElapsedSeconds(): number {
    const end = this.completedAtMs ?? Date.now();
    return Math.max(1, Math.round((end - this.startedAtMs) / 1000));
  }

  public reset(): void {
    this.act = 'ACT1_NOTICE';
    this.inventory.clear();
    this.readNotices.clear();
    this.scaleCodeRevealed = false;
    this.fuseBoxUnlocked = false;
    this.installedFuses.clear();
    this.mainLeverPulled = false;
    this.uiLocks.clear();
    this.startedAtMs = Date.now();
    this.completedAtMs = null;
  }

  public getObjectiveTextZh(): string {
    switch (this.act) {
      case 'ACT1_NOTICE':
        return this.readNotices.has('notice_1_emergency')
          ? '前往 Zone 2 新盈菜檔側，翻轉倒扣紅膠桶搵管理處鎖匙'
          : '查看 Zone 1 入口牆邊《管理處緊急停電通告》';
      case 'ACT2_OFFICE':
        return '帶銀匙去 Zone 6「管理處 OFFICE」開鐵盒取 Fuse A';
      case 'ACT3_BUTCHER':
        return this.scaleCodeRevealed
          ? '於 Zone 4 友誠興砧板旁拆開發泡膠箱取 Fuse B（密碼 1114）'
          : '前往 Zone 4 友誠興鮮肉檔：放重盤上電子磅並拆發泡膠箱取 Fuse B';
      case 'ACT4_ALLEY':
        return '去 Zone 5 誠信鮮菓後巷鋁梯底，打開生鏽電工盒取 Fuse C';
      case 'ACT5_FUSEBOX':
        return this.scaleCodeRevealed
          ? '前往 Zone 6 機房 PLANT ROOM 電箱入密碼 1114、插齊 3 條 Fuse 拉紅掣'
          : '前往 Zone 4 友誠興電子磅查 4 位密碼，再回 Zone 6 機房開總掣';
      case 'ACT6_ESCAPE':
        return '總電掣已拉下！即刻衝去西南角 EXIT 防煙雙門逃出街市！';
      case 'ENDING':
        return '你衝入了 01:44 AM 的暴雨夜街……';
    }
  }

  public getTargetZoneHint(): TargetZoneHint {
    switch (this.act) {
      case 'ACT1_NOTICE':
        return this.readNotices.has('notice_1_emergency')
          ? { zoneId: 'zone2_central_tcl', labelZh: 'Zone 2 新盈菜檔', x: 16.75, z: 6.75 }
          : { zoneId: 'zone1_entrance', labelZh: 'Zone 1 入口通告', x: 28.2, z: 4.8 };
      case 'ACT2_OFFICE':
        return { zoneId: 'zone6_utility_forbidden', labelZh: 'Zone 6 管理處 OFFICE', x: 10.88, z: 21.12 };
      case 'ACT3_BUTCHER':
        return { zoneId: 'zone4_butcher_pink', labelZh: 'Zone 4 友誠興鮮肉檔', x: 11.75, z: 13.2 };
      case 'ACT4_ALLEY':
        return { zoneId: 'zone5_sundries_alley', labelZh: 'Zone 5 誠信鮮菓暗巷', x: 7.95, z: 4.75 };
      case 'ACT5_FUSEBOX':
        return { zoneId: 'zone6_utility_forbidden', labelZh: 'Zone 6 PLANT ROOM 電箱', x: 16.4, z: 21.1 };
      case 'ACT6_ESCAPE':
      case 'ENDING':
        return { zoneId: 'zone6_utility_forbidden', labelZh: 'Zone 6 EXIT 緊急出口', x: 1.2, z: 21.8 };
    }
  }
}
