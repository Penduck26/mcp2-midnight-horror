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

export const REAL_PLACE_NAMES: Record<string, string> = {
  zone1_entrance: '入口大堂・海天堂旁',
  zone2_central_tcl: '新盈菜檔／明富凍肉一帶',
  zone3_roast_cooked: '燒味熟食廊・汕頭獅頭鵝',
  zone4_butcher_pink: '鮮肉海鮮街・友誠興／同興鮮肉',
  zone5_sundries_alley: '誠信鮮菓後巷・雜貨暗巷',
  zone6_utility_forbidden: '管理處與冷氣機房走廊',
};

export const STORY_NOTICES: Record<NoticeId, StoryNoticeContent> = {
  notice_1_emergency: {
    id: 'notice_1_emergency',
    style: 'laminated_notice',
    titleZh: '管理處緊急停電通告',
    subtitleZh: '尚鮮市場管理處 ・ 2024年11月14日（黑色暴雨警告）',
    bodyZh:
      '因黑色暴雨引致冷氣機房嚴重滲水，為防短路起火，工程部已拆走【3 條主保險絲 Fuse A / B / C】並自動落鎖所有大閘及緊急出口。\n\n' +
      '如值班職員需進入「管理處」領取【Fuse A】，管理處後備鎖匙暫放於「新盈菜檔」側邊個舊紅膠桶附近，值班人員請自行翻找。\n\n' +
      '切勿獨留場內。所有捲閘將於 01:30 全面上鎖。',
  },
  notice_2_ah_sze_note: {
    id: 'notice_2_ah_sze_note',
    style: 'soaked_handwritten',
    titleZh: '壓喺枱面嘅濕透便條',
    subtitleZh: '字跡急促顫抖 ・ 紙邊被雨水浸爛',
    bodyZh:
      '「死保安早走反鎖晒大閘！拍極玻璃都冇人應……我唔可以留低屋企批萬幾蚊貨浸壞。\n\n' +
      '我啱啱喺管理處攞走咗條 Fuse A。另一條【Fuse B】聽講收咗喺【友誠興鮮肉檔】砧板隔籬個發泡膠箱入面。\n\n' +
      '機房總電箱個 4 位密碼我唔記得寫去邊，只記得師傅講過——將隔籬個不鏽鋼重盤放上友誠興電子磅，個紅字錶盤就會自己跳出嚟！」',
  },
  notice_3_butcher_slip: {
    id: 'notice_3_butcher_slip',
    style: 'thermal_receipt',
    titleZh: '箱內濕透貨單',
    subtitleZh: '尚鮮鮮肉批發 ・ 2024-11-14 01:39',
    bodyZh:
      '【手寫補充字跡】\n' +
      '「仲爭最後一條【Fuse C】……頭先我跑去【誠信鮮菓】後面條水靴雜貨暗巷，唔小心喺把鋁梯邊滑親，腳扭傷企唔起身。\n\n' +
      '裝住 Fuse C 嘅舊金屬電工盒跌咗喺附近……好凍，隻錶好似唔識行，燈又係咁閃……」',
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
      '「外判保安鎖死咗全部門，電話冇訊號。我一定要插齊 Fuse A、B、C 去【冷氣機房】拉返起總電掣，推開【緊急出口】走出去……\n' +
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
 * Strictly tracks `completedInteractables` so solved props never re-prompt.
 */
export class StoryQuestManager {
  public act: StoryAct = 'ACT1_NOTICE';
  public readonly inventory = new Set<StoryItemId>();
  public readonly readNotices = new Set<NoticeId>();
  public readonly completedInteractables = new Set<string>();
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

  public markPropCompleted(propId: string): void {
    this.completedInteractables.add(propId);
  }

  public isPropCompleted(propId: string): boolean {
    return this.completedInteractables.has(propId);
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

    if (itemId === 'office_key') {
      this.markPropCompleted('story_red_bucket');
      this.advanceAct('ACT2_OFFICE');
    }
    if (itemId === 'fuse_a') {
      this.markPropCompleted('story_office_box');
      this.advanceAct('ACT3_BUTCHER');
    }
    if (itemId === 'fuse_b') {
      this.markPropCompleted('story_foam_box');
      this.advanceAct('ACT4_ALLEY');
    }
    if (itemId === 'fuse_c') {
      this.markPropCompleted('story_electrician_box');
      if (this.hasAllFuses()) this.advanceAct('ACT5_FUSEBOX');
    }
    return true;
  }

  public markNoticeClosed(noticeId: NoticeId): void {
    this.readNotices.add(noticeId);
    if (noticeId === 'notice_1_emergency') {
      this.markPropCompleted('story_notice_1');
    }
    this.emit('story:notice_closed', { noticeId, act: this.act });
  }

  public revealScaleCode(): void {
    this.scaleCodeRevealed = true;
    this.markPropCompleted('story_butcher_scale_tray');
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
      this.markPropCompleted('story_plant_fusebox');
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
    this.completedInteractables.clear();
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
          ? '到「新盈菜檔」側邊個舊紅膠桶附近搵管理處鎖匙'
          : '查看入口海天堂旁牆邊《管理處緊急停電通告》';
      case 'ACT2_OFFICE':
        return '前往「管理處」開啟櫃位鐵盒，尋找 Fuse A';
      case 'ACT3_BUTCHER':
        return this.scaleCodeRevealed
          ? '檢查「友誠興鮮肉檔」砧板旁發泡膠箱，尋找 Fuse B（密碼：1114）'
          : '前往「友誠興鮮肉檔」檢查電子磅與砧板旁發泡膠箱';
      case 'ACT4_ALLEY':
        return '前往「誠信鮮菓」後巷水靴暗巷，尋找跌落嘅金屬電工盒';
      case 'ACT5_FUSEBOX':
        return '前往「冷氣機房」輸入密碼 1114、插齊 Fuse A/B/C 並拉下主閘';
      case 'ACT6_ESCAPE':
        return '立即前往「緊急出口」推開防煙雙門逃出尚鮮市場！';
      case 'ENDING':
        return '已逃離尚鮮市場';
    }
  }

  public getTargetZoneHint(): TargetZoneHint {
    switch (this.act) {
      case 'ACT1_NOTICE':
        return this.readNotices.has('notice_1_emergency')
          ? { zoneId: 'zone2_central_tcl', labelZh: '新盈菜檔側・舊紅膠桶', x: 16.8, z: 6.8 }
          : { zoneId: 'zone1_entrance', labelZh: '入口大堂・海天堂旁通告', x: 27.6, z: 4.2 };
      case 'ACT2_OFFICE':
        return { zoneId: 'zone6_utility_forbidden', labelZh: '管理處櫃位鐵盒', x: 10.9, z: 21.4 };
      case 'ACT3_BUTCHER':
        return { zoneId: 'zone4_butcher_pink', labelZh: '友誠興鮮肉檔（電子磅／發泡膠箱）', x: 11.4, z: 13.5 };
      case 'ACT4_ALLEY':
        return { zoneId: 'zone5_sundries_alley', labelZh: '誠信鮮菓後巷・鋁梯附近', x: 7.9, z: 4.8 };
      case 'ACT5_FUSEBOX':
        return { zoneId: 'zone6_utility_forbidden', labelZh: '冷氣機房總電箱', x: 16.4, z: 21.1 };
      default:
        return { zoneId: 'zone6_utility_forbidden', labelZh: '緊急出口防煙雙門', x: 1.2, z: 21.8 };
    }
  }
}
