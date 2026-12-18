import {useEffect,useState} from 'react';
import {ChevronRight,Search} from 'lucide-react';
import type {LicenseCatalog} from '../models/about';
import {thirdPartyLicenses} from '../services/sbxApi';

export default function ThirdPartyLicenses() {
  const [catalog,setCatalog]=useState<LicenseCatalog|null>();
  const [query,setQuery]=useState('');
  const [expanded,setExpanded]=useState<string|null>(null);
  useEffect(()=>{thirdPartyLicenses().then(setCatalog,()=>setCatalog(null));},[]);

  const search=query.trim().toLowerCase();
  const packages=catalog?.packages.filter(pkg=>
    [pkg.name,pkg.version,pkg.license].some(value=>value.toLowerCase().includes(search))
  )??[];

  return <section className="licenses" aria-labelledby="licenses-title">
    <div className="about-heading">
      <h3 id="licenses-title">Drittanbieterlizenzen {catalog&&<span>({packages.length})</span>}</h3>
      {catalog&&<label className="license-search">
        <Search size={15}/>
        <input type="search" aria-label="Lizenzen durchsuchen" placeholder="Paket, Version oder Lizenz"
          value={query} onChange={event=>{setQuery(event.target.value);setExpanded(null);}}/>
      </label>}
    </div>
    {!catalog?<p>{catalog===null?'Lizenzen konnten nicht geladen werden.':'Lizenzen werden geladen …'}</p>:
      !packages.length?<p role="status">Keine passenden Lizenzen gefunden.</p>:
      <ul>{packages.map(pkg=>{
        const open=expanded===pkg.source;
        return <li key={pkg.source}>
          <button className="license-row" aria-expanded={open} onClick={()=>setExpanded(open?null:pkg.source)}>
            <ChevronRight size={15}/>
            <strong>{pkg.name}</strong><span>{pkg.version}</span><span>{pkg.license}</span>
          </button>
          {open&&<div className="license-text">
            <p>{pkg.license==='MPL-2.0'?'Quellcode unter MPL-2.0':'Quelle'} · {pkg.source}</p>
            {pkg.texts.map((index,i)=><pre key={i}>{catalog.texts[index]}</pre>)}
          </div>}
        </li>;
      })}</ul>}
  </section>;
}
