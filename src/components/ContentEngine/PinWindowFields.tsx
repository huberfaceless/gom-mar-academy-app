import { useContentHubCopy } from '../../i18n/useContentHubCopy';
import { defaultWindow, validWindow, type PinWindow } from '../../utils/pinSchedule';

export const plannerCopy = {
  de: {
    title:'Pinterest-Kampagne planen', settings:'Pinterest-Zeitfenster', from:'Von', to:'Bis', gap:'Mindestabstand in Stunden',
    invalid:'Wähle mindestens einen Tag, ein gültiges Zeitfenster am selben Tag und 1 bis 168 Stunden Abstand.',
    start:'Startdatum', replace:'Gespeicherte Entwurfstermine neu verteilen', preview:'Termine vorschlagen', save:'Als Entwurf speichern',
    hint:'Lokale Zeit. Die Planung ändert nur Entwürfe. Zum Veröffentlichen jeden Pin separat freigeben.',
    none:'Keine freien Pins. Entwürfe mit Termin bleiben standardmäßig erhalten.',
    error:'Planung nicht möglich. Prüfe Startdatum, Zeitfenster und Verbindung. Alle Termine müssen in 366 Tage passen.',
    saved:'Entwurf gespeichert. Kein Auftrag erstellt.', failed:'Speicherung nicht bestätigt. Bitte neu laden.',
    changed:'Die Terminlage hat sich geändert. Bitte erneut prüfen.', close:'Schließen', image:'Bild',
  },
  en: {
    title:'Plan Pinterest campaign', settings:'Pinterest time window', from:'From', to:'Until', gap:'Minimum gap in hours',
    invalid:'Choose at least one day, a valid same-day window and a gap of 1 to 168 hours.',
    start:'Start date', replace:'Reschedule dated drafts', preview:'Suggest dates', save:'Save as draft',
    hint:'Local time. Only drafts change. Approve each Pin separately to publish.',
    none:'No available Pins. Dated drafts are kept by default.',
    error:'Check start date, time window and connection. All dates must fit within 366 days.',
    saved:'Draft saved. No job created.', failed:'Save not confirmed. Please reload.',
    changed:'The schedule changed. Please review again.', close:'Close', image:'Image',
  },
  pl: {
    title:'Zaplanuj kampanię na Pinterest', settings:'Godziny publikacji na Pinterest', from:'Od', to:'Do', gap:'Minimalny odstęp w godzinach',
    invalid:'Wybierz przynajmniej jeden dzień, godziny w tym samym dniu i odstęp od 1 do 168 godzin.',
    start:'Data rozpoczęcia', replace:'Zmień terminy zaplanowanych wersji roboczych', preview:'Zaproponuj terminy', save:'Zapisz jako wersję roboczą',
    hint:'Czas lokalny. Zmiany dotyczą tylko wersji roboczych. Publikację każdego pina zatwierdź osobno.',
    none:'Brak wolnych pinów. Domyślnie zachowujemy zapisane terminy.',
    error:'Sprawdź datę, godziny i połączenie. Wszystkie terminy muszą się zmieścić w 366 dniach.',
    saved:'Zapisano wersję roboczą. Nie utworzono zlecenia.', failed:'Nie potwierdzono zapisu. Odśwież stronę.',
    changed:'Harmonogram uległ zmianie. Sprawdź ponownie.', close:'Zamknij', image:'Obraz',
  },
};
const field='block w-full rounded-lg border bg-white p-2';
export function PinWindowFields({value=defaultWindow,change}:{value?:PinWindow;change:(v:PinWindow)=>void}) {
  const {language}=useContentHubCopy();
  const t=plannerCopy[language];
  return <fieldset className="space-y-3 rounded-xl border p-4 text-sm">
    <legend className="font-bold">{t.settings} · {Intl.DateTimeFormat().resolvedOptions().timeZone}</legend>
    <div className="flex flex-wrap gap-3">{defaultWindow.days.map(day=>
      <label key={day} className="flex items-center gap-1">
        <input type="checkbox" checked={value.days.includes(day)} onChange={e=>change({...value,
          days:e.target.checked ? [...value.days,day] : value.days.filter(d=>d!==day)})}/>
        {new Date(2024,0,7+day).toLocaleDateString(language,{weekday:'short'})}
      </label>)}</div>
    <div className="grid gap-3 sm:grid-cols-3">
      {(['from','to'] as const).map(key=><label key={key}>{t[key]}
        <input required className={field} type="time" value={value[key]} onChange={e=>change({...value,[key]:e.target.value})}/>
      </label>)}
      <label>{t.gap}<input className={field} required type="number" min={1} max={168} value={value.hours || ''}
        onChange={e=>change({...value,hours:Number(e.target.value)})}/></label>
    </div>
    {!validWindow(value) && <p role="alert" className="text-red-700">{t.invalid}</p>}
  </fieldset>;
}
