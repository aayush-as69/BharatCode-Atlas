import Link from 'next/link';
import {classify,relevance,hiddenGem,SIGNALS} from '@/lib/source';

const FLAG_LABELS={duplicate_repo:'Shared repository',minimal_description:'Minimal description'};

export default function ProjectCard({p,compact=false,showGem=false}){
  const signals=Object.entries(classify(p)).filter(([,v])=>v).map(([k])=>k);
  const gem=hiddenGem(p);
  // Gem badges are reserved for dedicated hidden-gem shortlists.
  const isGem=showGem && Number.isFinite(p.gem) && p.gem===gem;
  return (
    <article className="card">
      <div className="cardhead">
        <span className="rank">#{p.rank}</span>
        {isGem&&<span className="gem">✦ Gem {gem}</span>}
      </div>
      <Link href={'/projects/'+encodeURIComponent(p.id)} className="name">{p.project_name}</Link>
      <p className="desc">{p.description}</p>
      <div className="metrics">
        <b>{p.votes}<span>votes</span></b>
        <b>{p.github_stars}<span>stars</span></b>
        <b>{p.community_score.toFixed(1)}<span>score</span></b>
      </div>
      <div className="tags">
        {signals.slice(0,4).map(t=><span className="tag" key={t}>{SIGNALS[t]?.label||t}</span>)}
        {(p.quality_flags||[]).map(f=><span className="tag" key={f} title="Data-quality note">{FLAG_LABELS[f]||f}</span>)}
        <span className="tag">Relevance {relevance(p)}</span>
      </div>
      {!compact&&(
        <div className="actions">
          <Link className="button small" href={'/projects/'+encodeURIComponent(p.id)}>View project</Link>
          <a className="button small ghost" href={p.github_repo} target="_blank" rel="noreferrer">GitHub ↗</a>
        </div>
      )}
    </article>
  );
}
