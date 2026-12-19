import { createSSRApp, h, type Component } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { calculateMoney } from '../../src/core/money'
import type { AppState, MoneyBreakdown, Pizza } from '../../src/core/types'
import ActorControls from '../../src/components/ActorControls.vue'
import FlavorPicker from '../../src/components/FlavorPicker.vue'
import HostPanel from '../../src/components/HostPanel.vue'
import LogPanel from '../../src/components/LogPanel.vue'
import MoneyPanel from '../../src/components/MoneyPanel.vue'
import PizzaCard from '../../src/components/PizzaCard.vue'

export function moneyOf(state: AppState): MoneyBreakdown {
  return state.gathering.result?.money ?? calculateMoney(state)
}

async function render(component: Component, props: Record<string, unknown>): Promise<string> {
  const app = createSSRApp({ render: () => h(component, props) })
  return renderToString(app)
}

async function renderChildren(children: Array<ReturnType<typeof h>>): Promise<string> {
  const app = createSSRApp({ render: () => h('div', children) })
  return renderToString(app)
}

function pizzaCardProps(state: AppState, pizza: Pizza) {
  return {
    pizza,
    state,
    money: moneyOf(state),
    isHost: state.actorId === state.hostId,
  }
}

/** Строка видимого текста из SSR HTML (теги/комментарии удалены, пробелы схлопнуты). */
export function screenText(html: string): string {
  return html
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<style[\s\S]*?<\/style>/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim()
}

export function countOccurrences(html: string, needle: string): number {
  if (!needle) return 0
  let count = 0
  let position = html.indexOf(needle)
  while (position !== -1) {
    count += 1
    position = html.indexOf(needle, position + needle.length)
  }
  return count
}

export function buttonIsDisabled(html: string, label: string): boolean {
  const buttons = html.match(/<button\b[^>]*>[\s\S]*?<\/button>/g) ?? []
  const target = buttons.find((button) => screenText(button).includes(label))
  if (!target) throw new Error(`Кнопка «${label}» не найдена в SSR-разметке`)
  const openTag = target.slice(0, target.indexOf('>') + 1)
  return /\sdisabled(?:\s|=|>)/.test(openTag)
}

export async function renderPizzaCard(state: AppState, pizzaId: string): Promise<string> {
  const pizza = state.gathering.pizzas.find((item) => item.id === pizzaId)
  if (!pizza) throw new Error(`Пицца ${pizzaId} не найдена`)
  return render(PizzaCard, pizzaCardProps(state, pizza))
}

export async function renderBoard(state: AppState): Promise<string> {
  if (state.gathering.pizzas.length === 0) return ''
  return renderChildren(
    state.gathering.pizzas.map((pizza) => h(PizzaCard, pizzaCardProps(state, pizza))),
  )
}

export async function renderFlavorPicker(state: AppState): Promise<string> {
  return render(FlavorPicker, { state })
}

export async function renderMoneyPanel(state: AppState): Promise<string> {
  return render(MoneyPanel, { state, money: moneyOf(state) })
}

export async function renderLogPanel(state: AppState): Promise<string> {
  return render(LogPanel, { state })
}

export async function renderHostPanel(state: AppState): Promise<string> {
  return render(HostPanel, { state })
}

export async function renderActorControls(state: AppState): Promise<string> {
  return render(ActorControls, { state })
}

export async function renderAll(state: AppState): Promise<string> {
  return renderChildren([
    h(FlavorPicker, { state }),
    h(HostPanel, { state }),
    h(ActorControls, { state }),
    ...state.gathering.pizzas.map((pizza) => h(PizzaCard, pizzaCardProps(state, pizza))),
    h(MoneyPanel, { state, money: moneyOf(state) }),
    h(LogPanel, { state }),
  ])
}
