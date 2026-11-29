/**
 * Landing page — a STATIC page.
 *
 * It lives at the top level of src/pages/ (not under (app)/), so it renders
 * with no DeepSpace providers: no auth session fetch, no records WebSocket.
 * It is also prerendered to static HTML at build (prerender.ts), so keep it
 * renderable without a browser: no window/document during render, no
 * DeepSpace hooks. `<Seo>` comes first and reads src/seo.ts.
 *
 * SWATCH (confidence-styles.ts) is plain class strings plus a type-only
 * import, so it is safe in this bundle.
 */

import { Link } from 'react-router-dom'
import { Seo } from '../components/Seo'
import { SWATCH } from '../components/map/confidence-styles'
import { APP_NAME } from '../constants'
import { seo } from '../seo'

const STEPS = [
  {
    title: 'Paste a syllabus',
    body: 'GapMap turns your course outline into a shared concept map of topics and links.',
    swatch: SWATCH.red,
  },
  {
    title: 'Rate your confidence',
    body: 'Everyone rates each topic. The map colors itself by the group average.',
    swatch: SWATCH.yellow,
  },
  {
    title: 'Run a study session',
    body: 'A host leads a live session aimed at the red topics, the ones the group finds hardest.',
    swatch: SWATCH.green,
  },
] as const

export default function Landing() {
  return (
    <>
      <Seo {...seo} path="/" />
      <div
        data-testid="static-landing"
        className="flex min-h-screen flex-col items-center justify-center px-6 py-16 text-center"
      >
        <p className="mb-3 text-sm uppercase tracking-widest text-muted-foreground">{APP_NAME}</p>
        <h1 className="mb-4 max-w-2xl text-4xl font-bold tracking-tight text-foreground sm:text-5xl">
          See where your study group is lost.
        </h1>
        <p className="mb-10 max-w-md text-muted-foreground">
          A live concept map of your course, colored by how confident your group feels about
          each topic, so study time goes to the gaps.
        </p>

        <ol className="mb-10 grid w-full max-w-3xl gap-4 text-left sm:grid-cols-3">
          {STEPS.map((step, i) => (
            <li key={step.title} className="rounded-lg border border-border bg-card p-4">
              <div className="mb-2 flex items-center gap-2">
                <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${step.swatch}`} aria-hidden />
                <span className="text-xs text-muted-foreground">Step {i + 1}</span>
              </div>
              <h2 className="mb-1 text-sm font-semibold text-foreground">{step.title}</h2>
              <p className="text-sm text-muted-foreground">{step.body}</p>
            </li>
          ))}
        </ol>

        <Link
          to="/home"
          className="inline-flex items-center gap-2 rounded-full bg-primary px-5 py-2.5 text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90"
        >
          Get started
        </Link>
      </div>
    </>
  )
}
