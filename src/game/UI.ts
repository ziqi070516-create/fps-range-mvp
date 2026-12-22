export type MenuMode = 'start' | 'paused' | 'gameover';

export class UI {
  private readonly hpBarFill = document.getElementById('hp-bar-fill') as HTMLDivElement;
  private readonly hpValue = document.getElementById('hp-value') as HTMLSpanElement;
  private readonly killsValue = document.getElementById('kills-value') as HTMLSpanElement;
  private readonly scoreValue = document.getElementById('score-value') as HTMLSpanElement;

  private readonly ammoPanel = document.getElementById('ammo-panel') as HTMLDivElement;
  private readonly ammoCurrent = document.getElementById('ammo-current') as HTMLSpanElement;
  private readonly ammoMax = document.getElementById('ammo-max') as HTMLSpanElement;

  private readonly crosshair = document.getElementById('crosshair') as HTMLDivElement;
  private readonly damageVignette = document.getElementById('damage-vignette') as HTMLDivElement;

  private readonly menuOverlay = document.getElementById('menu-overlay') as HTMLDivElement;
  private readonly menuTitle = document.getElementById('menu-title') as HTMLHeadingElement;
  private readonly menuSubtitle = document.getElementById('menu-subtitle') as HTMLParagraphElement;
  private readonly menuStats = document.getElementById('menu-stats') as HTMLDivElement;
  private readonly finalKills = document.getElementById('final-kills') as HTMLElement;
  private readonly finalScore = document.getElementById('final-score') as HTMLElement;
  private readonly startBtn = document.getElementById('start-btn') as HTMLButtonElement;

  private hitTimer: number | null = null;
  private damageTimer: number | null = null;

  public onStartClick(handler: () => void): void {
    this.startBtn.addEventListener('click', handler);
  }

  public updateStats(hp: number, maxHp: number, kills: number, score: number): void {
    const pct = Math.max(0, Math.min(100, (hp / maxHp) * 100));
    this.hpBarFill.style.width = `${pct}%`;
    this.hpBarFill.style.backgroundColor = pct > 50 ? '#22c55e' : pct > 25 ? '#f59e0b' : '#ef4444';
    this.hpValue.textContent = String(Math.ceil(hp));
    this.killsValue.textContent = String(kills);
    this.scoreValue.textContent = String(score);
  }

  public updateAmmo(current: number, max: number, isReloading: boolean): void {
    this.ammoCurrent.textContent = String(current);
    this.ammoMax.textContent = String(max);
    this.ammoCurrent.classList.toggle('low', current <= 8);
    this.ammoPanel.classList.toggle('reloading', isReloading);
  }

  public flashCrosshair(): void {
    this.crosshair.classList.add('hit');
    if (this.hitTimer !== null) {
      window.clearTimeout(this.hitTimer);
    }
    this.hitTimer = window.setTimeout(() => {
      this.crosshair.classList.remove('hit');
      this.hitTimer = null;
    }, 110);
  }

  public flashDamage(): void {
    this.damageVignette.classList.add('active');
    if (this.damageTimer !== null) {
      window.clearTimeout(this.damageTimer);
    }
    this.damageTimer = window.setTimeout(() => {
      this.damageVignette.classList.remove('active');
      this.damageTimer = null;
    }, 180);
  }

  public showMenu(mode: MenuMode, kills = 0, score = 0): void {
    this.menuOverlay.classList.remove('hidden');

    if (mode === 'start') {
      this.menuTitle.textContent = '3D 靶场射击训练';
      this.menuSubtitle.textContent =
        '在室内训练场中移动并摧毁红色移动标靶。注意保持距离，避免被近身扣血。';
      this.startBtn.textContent = '点击开始游戏';
      this.menuStats.classList.add('hidden');
    } else if (mode === 'paused') {
      this.menuTitle.textContent = '游戏已暂停';
      this.menuSubtitle.textContent = '按 ESC 释放鼠标指针。点击下方按钮返回训练场继续射击。';
      this.startBtn.textContent = '继续游戏';
      this.menuStats.classList.add('hidden');
    } else {
      this.menuTitle.textContent = '生命值耗尽';
      this.menuSubtitle.textContent = '你在训练场中被敌人近身击败了，点击重新开始挑战！';
      this.startBtn.textContent = '重新开始游戏';
      this.finalKills.textContent = String(kills);
      this.finalScore.textContent = String(score);
      this.menuStats.classList.remove('hidden');
    }
  }

  public hideMenu(): void {
    this.menuOverlay.classList.add('hidden');
  }
}
