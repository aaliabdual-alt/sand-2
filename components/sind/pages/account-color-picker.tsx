'use client'

import { useState, type CSSProperties } from 'react'
import { Check, Plus, X } from 'lucide-react'
import { ACCOUNT_PRESET_COLORS, normalizeHexColor } from '@/lib/sind/colors'
import { Button } from '../ui'

export function AccountColorPicker({
  value,
  customColors = [],
  onChange,
  onAddCustomColor,
  onRemoveCustomColor,
  label = 'لون البطاقة',
}: {
  value: string
  customColors?: string[]
  onChange: (color: string) => void
  onAddCustomColor?: (color: string) => void
  onRemoveCustomColor?: (color: string) => void
  label?: string
}) {
  const [draftHex, setDraftHex] = useState(normalizeHexColor(value) ?? '#0f766e')
  const [hexInput, setHexInput] = useState((normalizeHexColor(value) ?? '#0f766e').toUpperCase())
  const presetValues = new Set<string>(ACCOUNT_PRESET_COLORS.map((item) => item.value.toLowerCase()))
  const savedExtras = customColors.filter((hex) => !presetValues.has(hex.toLowerCase()))
  const activeHex = normalizeHexColor(value)
  const extraVisible = activeHex && !presetValues.has(activeHex) && !savedExtras.some((hex) => hex.toLowerCase() === activeHex)
    ? [...savedExtras, activeHex]
    : savedExtras

  function selectColor(color: string) {
    const normalized = normalizeHexColor(color) ?? color
    setDraftHex(normalized)
    setHexInput(normalized.toUpperCase())
    onChange(normalized)
  }

  function handleHexTyping(raw: string) {
    setHexInput(raw.toUpperCase())
    const normalized = normalizeHexColor(raw)
    if (normalized) {
      setDraftHex(normalized)
      onChange(normalized)
    }
  }

  function handleAddColor() {
    const normalized = normalizeHexColor(hexInput) ?? normalizeHexColor(draftHex)
    if (!normalized) return
    onAddCustomColor?.(normalized)
    selectColor(normalized)
  }

  return (
    <fieldset className="account-color-field">
      <legend>{label}</legend>
      <div className="account-color-options">
        {ACCOUNT_PRESET_COLORS.map((color) => {
          const selected = value.toLowerCase() === color.value.toLowerCase()
          return (
            <button
              key={color.value}
              type="button"
              aria-label={color.name}
              aria-pressed={selected}
              title={color.name}
              style={{ '--swatch-color': color.value } as CSSProperties}
              className="account-color-swatch"
              onClick={() => selectColor(color.value)}
            >
              <Check size={15} />
            </button>
          )
        })}

        {extraVisible.map((hex) => {
          const selected = value.toLowerCase() === hex.toLowerCase()
          return (
            <span className="account-color-custom-wrap" key={hex}>
              <button
                type="button"
                aria-label={`لون مخصص ${hex}`}
                aria-pressed={selected}
                title={`لون مخصص (${hex})`}
                style={{ '--swatch-color': hex } as CSSProperties}
                className="account-color-swatch"
                onClick={() => selectColor(hex)}
              >
                <Check size={15} />
              </button>
              {onRemoveCustomColor && (
                <button
                  type="button"
                  className="account-color-remove"
                  aria-label={`حذف اللون ${hex}`}
                  onClick={() => onRemoveCustomColor(hex)}
                >
                  <X size={10} />
                </button>
              )}
            </span>
          )
        })}
      </div>

      <div className="account-color-adder">
        <label className="account-color-native-pick" title="اختر أي درجة لون">
          <input
            type="color"
            value={draftHex}
            onChange={(event) => selectColor(event.target.value)}
            aria-label="منتقي اللون المخصص"
          />
          <span className="account-color-preview-dot" style={{ background: draftHex }} />
          <span>اختر درجة</span>
        </label>
        <input
          className="form-input account-color-hex-input"
          dir="ltr"
          value={hexInput}
          onChange={(event) => handleHexTyping(event.target.value)}
          maxLength={7}
          placeholder="#0F766E"
          aria-label="رمز اللون السداسي"
        />
        <Button type="button" variant="outline" size="sm" onClick={handleAddColor}>
          <Plus size={14} /> حفظ وإضافة اللون
        </Button>
      </div>
    </fieldset>
  )
}
