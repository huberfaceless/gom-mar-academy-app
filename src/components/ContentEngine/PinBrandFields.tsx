import { useRef, useState } from 'react';
import { useContentHubCopy } from '../../i18n/useContentHubCopy';
import type { ProjectSettings } from '../../types/contentEngine';
import { projectPinWebsite } from '../../utils/pinBranding';
import { brandFonts, brandProfile, compactLogo, initialBrand, motions, type BrandProfile } from '../../utils/pinBrandProfile';

const copy = {
  de: ['Pinterest-Markenprofil','Hintergrund','Text','Akzent','Schrift','Videoanteil','Dauer','Animation','Logo entfernen','PNG, JPG oder WebP bis 2 MB','Logo konnte nicht geladen werden.','Automatisch','Zoom','Zeile für Zeile','Checkliste','Bild und Text','Fokuskreis','Vorhang','Vorgaben für neue Exporte. Gespeicherte Videos bleiben erhalten.'],
  en: ['Pinterest brand profile','Background','Text','Accent','Font','Video share','Duration','Animation','Remove logo','PNG, JPG or WebP up to 2 MB','Could not load logo.','Automatic','Zoom','Line by line','Checklist','Image and text','Focus ring','Curtain','Defaults for new exports. Saved videos are kept.'],
  pl: ['Profil marki na Pinterest','Tło','Tekst','Akcent','Czcionka','Udział filmów','Czas','Animacja','Usuń logo','PNG, JPG lub WebP do 2 MB','Nie udało się wczytać logo.','Automatycznie','Zbliżenie','Wiersz po wierszu','Lista kontrolna','Obraz i tekst','Okrąg','Kurtyna','Ustawienia nowych eksportów. Zapisane filmy pozostaną bez zmian.'],
};

export function PinBrandFields({ project, update, busy, setBusy, videoEnabled }: { videoEnabled:boolean; busy:boolean; setBusy:(busy:boolean)=>void; project:ProjectSettings; update:(profile:BrandProfile|null)=>void }) {
  const {language} = useContentHubCopy();
  const t = copy[language];
  const b = brandProfile(project);
  const [error,setError] = useState(false);

  const input = useRef<HTMLInputElement>(null);
  const field = 'block w-full rounded-lg border p-2';
  return <fieldset className="space-y-3 rounded-xl border border-teal-200 p-4 text-sm">
    <label className="flex items-center gap-2 font-bold">
      <input type="checkbox" checked={!!b} disabled={busy} onChange={e=>update(e.target.checked ? initialBrand : null)}/>{t[0]}
    </label>
    {b && <>
      <div className="flex items-center gap-3 rounded-lg border-b-4 p-3 break-all" style={{background:b.background,color:b.foreground,borderColor:b.accent,fontFamily:brandFonts[b.font]}}>
        {b.logo && <img alt="Logo" className="w-20" src={b.logo}/>}
        <strong>{projectPinWebsite(project) || project.name}</strong>
      </div>
      <fieldset disabled={busy} className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {(['background','foreground','accent'] as const).map((key,i)=><label key={key}>{t[i+1]}
          <input className="block h-9 w-full" type="color" value={b[key]} onChange={e=>update({...b,[key]:e.target.value})}/>
        </label>)}
        <label>{t[4]}<select className={field} value={b.font} onChange={e=>update({...b,font:e.target.value as BrandProfile['font']})}>
          {Object.entries(brandFonts).map(([k,v])=><option key={k} value={k}>{v.split(',')[0]}</option>)}
        </select></label>
        {videoEnabled && <><label>{t[5]}<select className={field} value={b.videoPercent} onChange={e=>update({...b,videoPercent:Number(e.target.value)})}>
          {[0,25,50,75,100].map(n=><option key={n} value={n}>{n}%</option>)}
        </select></label>
        <label>{t[6]}<select className={field} value={b.seconds} onChange={e=>update({...b,seconds:Number(e.target.value) as BrandProfile['seconds']})}>
          {[6,10,15].map(n=><option key={n} value={n}>{n} s</option>)}
        </select></label>
        <label className="col-span-2">{t[7]}<select className={field} value={b.motion} onChange={e=>update({...b,motion:e.target.value as BrandProfile['motion']})}>
          {motions.map((m,i)=><option key={m} value={m}>{t[11+i]}</option>)}
        </select></label>
        </>}
      </fieldset>
      <label className="block">Logo · {t[9]}<input ref={input} className={field} type="file" accept="image/png,image/jpeg,image/webp" disabled={busy}
        onChange={async e=>{
          const file=e.target.files?.[0];
          if (!file) return;
          e.target.value='';
          setBusy(true);setError(false);
          try {
            const logo=await compactLogo(file);
            if(input.current) update({...b,logo});
          } catch {setError(true);}
          finally {setBusy(false);}
        }}/></label>
      {busy && <progress/>}
      {error && <p role="alert">{t[10]}</p>}
      {b.logo && <button className="underline" disabled={busy} type="button" onClick={()=>update({...b,logo:''})}>{t[8]}</button>}
      <p className="text-xs">{t[18]}</p>
    </>}
  </fieldset>;
}
