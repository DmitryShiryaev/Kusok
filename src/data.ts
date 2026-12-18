import peopleJson from '../data/people.json'
import menuJson from '../data/menu.json'
import type { Menu, PersonSeed } from './core/types'

export const PEOPLE: PersonSeed[] = peopleJson as PersonSeed[]
export const MENU_DATA: Menu = menuJson as unknown as Menu
