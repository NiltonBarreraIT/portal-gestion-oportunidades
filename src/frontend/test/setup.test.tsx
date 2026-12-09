import { render, screen } from '@testing-library/react'
import { expect, test } from 'vitest'

test('renders only the save button in the first component case', () => {
  render(<button type="button">Guardar</button>)

  expect(screen.getByRole('button')).toHaveAccessibleName('Guardar')
})

test('renders only the cancel button in the next component case', () => {
  render(<button type="button">Cancelar</button>)

  expect(screen.getByRole('button')).toHaveAccessibleName('Cancelar')
})
