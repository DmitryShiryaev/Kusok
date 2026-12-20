<script setup lang="ts">
import { computed } from 'vue'
import type { SliceState } from '../core/types'

const props = defineProps<{
  claimId: string | null
  sliceNumber: number
  state: SliceState
  owner: { id: string; name: string; color: string } | null
  flavorName: string
  pizzaName: string
  isOwn: boolean
  disabled: boolean
  highlighted: boolean
  x: number
  y: number
}>()

const emit = defineEmits<{
  (event: 'release', claimId: string): void
}>()

const initials = computed(() => {
  if (!props.owner) return ''
  const parts = props.owner.name.trim().split(/\s+/)
  return parts
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('')
})

const ariaLabel = computed(() => {
  const base = `Кусок ${props.sliceNumber}, ${props.flavorName}`
  if (props.state === 'CLAIMED' && props.owner) {
    return `${base}, занят: ${props.owner.name}${props.isOwn ? ' (вы)' : ''}`
  }
  if (props.state === 'ORDERED' && props.owner) {
    return `${base}, в заказе, владелец ${props.owner.name}`
  }
  if (props.state === 'COMMON') {
    return `${base}, общий, оплачен вскладчину`
  }
  return `${base}, свободен`
})

const buttonStyle = computed<Record<string, string>>(() => {
  const style: Record<string, string> = {
    left: `${props.x}px`,
    top: `${props.y}px`,
  }
  if (props.owner && (props.state === 'CLAIMED' || props.state === 'ORDERED')) {
    style['--owner-color'] = props.owner.color
    if (props.state === 'CLAIMED') {
      style.background = 'rgba(255, 255, 255, 0.86)'
      style.borderColor = props.owner.color
    } else {
      style.background = props.owner.color
      style.borderColor = props.owner.color
    }
  }
  return style
})

function onClick() {
  if (props.disabled) return
  if (props.state === 'CLAIMED' && props.isOwn && props.claimId) {
    emit('release', props.claimId)
  }
}
</script>

<template>
  <button
    type="button"
    class="slice-seat"
    :class="[
      `slice-seat--${state.toLowerCase()}`,
      {
        'slice-seat--own': isOwn && state === 'CLAIMED',
        'slice-seat--disabled': disabled,
        'slice-seat--moved': highlighted,
      },
    ]"
    :style="buttonStyle"
    :disabled="disabled"
    :aria-label="ariaLabel"
    :title="ariaLabel"
    @click="onClick"
  >
    <template v-if="state === 'FREE'">
      <svg class="slice-seat__plus" viewBox="0 0 24 24" aria-hidden="true">
        <path
          d="M12 5v14M5 12h14"
          fill="none"
          stroke="currentColor"
          stroke-width="2.4"
          stroke-linecap="round"
        />
      </svg>
    </template>
    <template v-else-if="state === 'CLAIMED' && owner">
      <span class="slice-seat__initials" aria-hidden="true">{{ initials }}</span>
    </template>
    <template v-else-if="state === 'ORDERED' && owner">
      <svg class="slice-seat__icon" viewBox="0 0 24 24" aria-hidden="true">
        <path d="M5 12.5 10 17 19 7" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" />
      </svg>
      <svg class="slice-seat__lock" viewBox="0 0 24 24" aria-hidden="true">
        <rect x="6" y="11" width="12" height="9" rx="2" fill="currentColor" />
        <path d="M8.5 11V8a3.5 3.5 0 0 1 7 0v3" fill="none" stroke="currentColor" stroke-width="2" />
      </svg>
    </template>
    <template v-else-if="state === 'COMMON'">
      <svg class="slice-seat__lock" viewBox="0 0 24 24" aria-hidden="true">
        <rect x="6" y="11" width="12" height="9" rx="2" fill="currentColor" />
        <path d="M8.5 11V8a3.5 3.5 0 0 1 7 0v3" fill="none" stroke="currentColor" stroke-width="2" />
      </svg>
      <span class="slice-seat__common-text" aria-hidden="true">общий</span>
    </template>
  </button>
</template>

<style scoped>
.slice-seat {
  position: absolute;
  width: 44px;
  height: 44px;
  transform: translate(-50%, -50%);
  border-radius: 50%;
  border: 2px dashed #ffffff;
  background: rgba(34, 24, 15, 0.44);
  color: #fff;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 0;
  cursor: pointer;
  font: inherit;
  line-height: 1;
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.28);
  transition:
    transform 0.12s ease,
    background 0.12s ease;
  touch-action: manipulation;
}
.slice-seat:hover:not(:disabled) {
  transform: translate(-50%, -50%) scale(1.06);
}
.slice-seat:focus-visible {
  outline: 3px solid #1b1a17;
  outline-offset: 2px;
}
.slice-seat--claimed {
  border-style: solid;
  border-width: 3px;
  color: #1f1812;
  font-weight: 800;
}
.slice-seat--own {
  box-shadow:
    0 0 0 2px #fff,
    0 2px 6px rgba(0, 0, 0, 0.35);
}
.slice-seat--moved {
  box-shadow:
    0 0 0 3px #f2b632,
    0 0 0 5px rgba(31, 26, 23, 0.65),
    0 2px 7px rgba(0, 0, 0, 0.35);
  animation: seat-moved-pulse 1.3s ease-in-out infinite;
}
@keyframes seat-moved-pulse {
  0%,
  100% {
    filter: brightness(1);
  }
  50% {
    filter: brightness(1.15);
  }
}
@media (prefers-reduced-motion: reduce) {
  .slice-seat--moved {
    animation: none;
  }
}
.slice-seat--owned-by-other {
  cursor: pointer;
}
.slice-seat--ordered {
  border-style: solid;
  color: #fff;
  cursor: default;
}
.slice-seat--common {
  border-style: solid;
  border-color: #5a5147;
  background: rgba(255, 255, 255, 0.82);
  color: #3d352c;
  cursor: default;
  flex-direction: column;
  gap: 0;
}
.slice-seat--disabled {
  cursor: not-allowed;
}
.slice-seat--free.slice-seat--disabled {
  opacity: 0.68;
  cursor: default;
}
.slice-seat__plus {
  display: block;
  width: 22px;
  height: 22px;
  flex: none;
  filter: drop-shadow(0 1px 2px rgba(0, 0, 0, 0.45));
}
.slice-seat__initials {
  font-size: 13px;
  letter-spacing: 0.02em;
}
.slice-seat__icon {
  width: 21px;
  height: 21px;
}
.slice-seat__lock {
  width: 8px;
  height: 8px;
  position: absolute;
  right: 3px;
  bottom: 3px;
  opacity: 0.9;
}
.slice-seat--common .slice-seat__lock {
  position: static;
  width: 12px;
  height: 12px;
}
.slice-seat__common-text {
  font-size: 10px;
  font-weight: 700;
  line-height: 1;
}
</style>
