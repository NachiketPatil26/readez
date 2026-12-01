"use client"

import * as React from "react"
import { cn } from "cn"
import { Slider as SliderPrimitive } from "radix-ui"

function Slider({
  className,
  defaultValue,
  value,
  min = 0,
  max = 100,
  onValueChange,
  onValueCommit,
  ...props
}: React.ComponentProps<typeof SliderPrimitive.Root>) {
  // The thumb follows the pointer instantly from local state; the (possibly expensive)
  // onValueChange is coalesced to at most once per animation frame.
  const [local, setLocal] = React.useState<number[] | null>(null)
  const pending = React.useRef<number[] | null>(null)
  const frame = React.useRef(0)
  React.useEffect(() => () => cancelAnimationFrame(frame.current), [])
  const handleChange = (v: number[]) => {
    setLocal(v)
    pending.current = v
    if (!frame.current) {
      frame.current = requestAnimationFrame(() => {
        frame.current = 0
        if (pending.current) onValueChange?.(pending.current)
      })
    }
  }
  const handleCommit = (v: number[]) => {
    cancelAnimationFrame(frame.current)
    frame.current = 0
    pending.current = null
    onValueChange?.(v)
    setLocal(null)
    onValueCommit?.(v)
  }
  value = local ?? value
  const _values = React.useMemo(
    () =>
      Array.isArray(value)
        ? value
        : Array.isArray(defaultValue)
          ? defaultValue
          : [min, max],
    [value, defaultValue, min, max]
  )

  return (
    <SliderPrimitive.Root
      data-slot="slider"
      defaultValue={defaultValue}
      value={value}
      min={min}
      max={max}
      onValueChange={handleChange}
      onValueCommit={handleCommit}
      className={cn(
        "relative flex w-full touch-none items-center select-none data-disabled:opacity-50 data-vertical:h-full data-vertical:min-h-40 data-vertical:w-auto data-vertical:flex-col",
        className
      )}
      {...props}
    >
      <SliderPrimitive.Track
        data-slot="slider-track"
        className="relative grow overflow-hidden rounded-full bg-foreground/12 data-horizontal:h-[5px] data-horizontal:w-full data-vertical:h-full data-vertical:w-1"
      >
        <SliderPrimitive.Range
          data-slot="slider-range"
          className="absolute bg-primary select-none data-horizontal:h-full data-vertical:w-full"
        />
      </SliderPrimitive.Track>
      {Array.from({ length: _values.length }, (_, index) => (
        <SliderPrimitive.Thumb
          data-slot="slider-thumb"
          key={index}
          className="glass-chip relative block h-[18px] w-[30px] shrink-0 cursor-grab rounded-full bg-white/80 transition-[transform,box-shadow] duration-150 select-none after:absolute after:-inset-2.5 hover:scale-105 focus-visible:ring-3 focus-visible:ring-ring/40 focus-visible:outline-hidden active:scale-110 active:cursor-grabbing disabled:pointer-events-none disabled:opacity-50 dark:bg-white/85"
        />
      ))}
    </SliderPrimitive.Root>
  )
}

export { Slider }
