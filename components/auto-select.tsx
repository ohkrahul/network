'use client'

/** A native select that submits its form on change, for filters in a plain GET form. */
export function AutoSelect(props: React.ComponentProps<'select'>) {
  return <select {...props} onChange={(e) => e.currentTarget.form?.requestSubmit()} />
}
