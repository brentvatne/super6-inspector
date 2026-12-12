export type Mechanism = 'knob' | 'fader' | 'lever';

export function transform(kind:Mechanism, position:number) {
  switch(kind) {
    case 'knob': return `translate(0 -2) rotate(${position})`;
    case 'fader': return `translate(0 ${position})`;
    case 'lever': return `translate(0 ${-20*position})`;
  }
}

export function travel(kind:Mechanism, from:number, to:number, elapsed:number) {
  // The pointer follows the knob's mechanical arc, including across twelve o'clock.
  const distance = Math.abs(to-from);
  const duration = kind==='lever' ? 155 : 210 + 150*Math.min(1,distance/(kind==='knob'?300:100));
  if (elapsed>=duration || from===to) return to;
  if (elapsed<=0) return from;
  const t=elapsed/duration;
  const progress=kind==='lever' ? t*t*(3-2*t) : 1-(1-t)**3;
  return from+(to-from)*progress;
}

// Retarget the running animation without cancelling its pending frame.
export class PanelMotion {
  private frame = 0;
  private positions = new Map<string,number>();
  private moves:((now:number,draw:boolean)=>boolean)[]=[];

  private tick=()=>{
    this.frame=0;
    const now=performance.now();
    this.moves=this.moves.filter(move=>move(now,true));
    if(this.moves.length) this.frame=requestAnimationFrame(this.tick);
  };

  update(root:Element,repeating=false) {
    const start=performance.now();
    // Key repeat can arrive faster than the display paints.
    if(repeating) for(const move of this.moves) move(start,false);
    this.moves=[];
    const previous=this.positions;
    const positions=this.positions=new Map<string,number>();
    const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
    for (const el of root.querySelectorAll<SVGElement>('[data-mechanism]')) {
      const id=el.closest('[data-part]')!.getAttribute('data-part')!;
      const kind=el.dataset.mechanism as Mechanism;
      const to=Number(el.dataset.position);
      const from=previous.get(id);
      positions.set(id,to);
      if(reduced || from===undefined || from===to) continue;
      const stem=kind==='lever'?el.previousElementSibling:null;
      const move=(now:number,draw:boolean)=>{
        const n=travel(kind,from,to,(now-start)*(repeating?2:1));
        positions.set(id,n);
        if(draw) {
          el.setAttribute('transform',transform(kind,n));
          stem?.setAttribute('transform',`scale(1 ${-n})`);
        }
        return n!==to;
      };
      move(start,true);
      this.moves.push(move);
    }
    if(this.moves.length && !this.frame) this.frame=requestAnimationFrame(this.tick);
  }
}
