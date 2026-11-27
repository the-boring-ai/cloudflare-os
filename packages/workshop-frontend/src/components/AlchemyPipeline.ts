import { UiSchema } from '@effect/ui'
import { BrowserHost, Html } from '@effect/ui/html'
import { Effect, Fiber, Layer, Schema } from 'effect'

const Lane = Schema.Struct({
  name: Schema.String, label: Schema.String, backlog: Schema.Number, ageMinutes: Schema.NullOr(Schema.Number),
})
const Counts = Schema.Struct({ name: Schema.String, enqueued: Schema.Number, acknowledged: Schema.Number })
const Window = Schema.Struct({ start: Schema.String, end: Schema.String, counts: Schema.Array(Counts) })
const Pipeline = Schema.Struct({ observedAt: Schema.String, lanes: Schema.Array(Lane), windows: Schema.Array(Window) })
const Nav = UiSchema.TaggedEnum({ Earlier: {}, Later: {} })
const number = new Intl.NumberFormat()
const time = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
const button = 'rounded-lg border border-kumo-line px-3 py-1 text-sm disabled:opacity-50'
const cell = 'whitespace-nowrap px-3 py-2 text-right tabular-nums'

const Trends = Html.component({
  name: 'BilyQueueThroughput', props: Pipeline, model: Schema.Number, message: Nav,
}).make({
  init: () => 0,
  update: {
    Earlier: ($) => Math.min($.model + 1, $.props.windows.length - 1),
    Later: ($) => Math.max($.model - 1, 0),
  },
  view: (h, offset) => {
    const window = h.props.windows[h.props.windows.length - 1 - offset]!
    const headers = ['Queue', 'Enqueued', 'Acknowledged', 'Waiting now', 'Oldest now']
    return h.section.attr('aria-label', 'Queue throughput').children(
      h.h2.class('font-semibold text-kumo-default').children('Queue throughput'),
      h.div.class('my-2 flex flex-wrap items-center gap-2').children(
        h.button.attr('type', 'button').class(button).disabled(offset >= h.props.windows.length - 1).on('click', Nav.Earlier()).children('Earlier'),
        h.button.attr('type', 'button').class(button).disabled(offset === 0).on('click', Nav.Later()).children('Later'),
        h.span.attr('aria-live', 'polite').class('text-sm text-kumo-subtle').children(time(window.start) + '–' + time(window.end)),
      ),
      h.div.class('overflow-x-auto rounded-lg border border-kumo-line').children(
        h.table.class('w-full text-sm').children(
          h.caption.class('sr-only').children('Queue operations in the selected interval and backlog at observation time'),
          h.thead.class('bg-kumo-elevated text-kumo-subtle').children(h.tr(...headers.map((label,i) =>
            h.th.attr('scope','col').class(i === 0 ? 'px-3 py-2 text-left' : cell).children(label)))),
          h.tbody(...h.props.lanes.map(lane => {
            const counts = window.counts.find(row => row.name === lane.name)!
            return h.tr.class('border-t border-kumo-line').children(
              h.th.attr('scope','row').class('px-3 py-2 text-left font-medium').children(lane.label),
              ...[number.format(counts.enqueued), number.format(counts.acknowledged), number.format(lane.backlog),
                lane.ageMinutes === null ? (lane.backlog ? 'Unknown' : '—') : number.format(lane.ageMinutes) + ' min']
                .map(value => h.td.class(cell).children(value)),
            )
          })),
        )
      ),
      h.p.class('mt-2 text-sm text-kumo-subtle').children('Backlog observed ' + new Date(h.props.observedAt).toLocaleString()),
    )
  }
})

export function mountPipeline(node: HTMLElement, value: unknown) {
  if (!Schema.is(Pipeline)(value) || !value.windows.length || !value.lanes.length ||
      !Number.isFinite(Date.parse(value.observedAt)) || value.windows.some(w =>
        !Number.isFinite(Date.parse(w.start)) || !Number.isFinite(Date.parse(w.end)) ||
        value.lanes.some(lane => !w.counts.some(row => row.name === lane.name)))) {
    throw new Error('Incomplete queue throughput')
  }
  const fiber = Effect.runFork(Layer.launch(BrowserHost.mount(Trends, value, node, { head: false })))
  return () => { Effect.runFork(Fiber.interrupt(fiber)) }
}
