import clsx from 'clsx'

export const itemStyle = clsx(
  'duration-200 hover:bg-item-hover',
  'flex w-full cursor-pointer items-center rounded-md pr-2.5 text-sm font-medium !leading-loose',
  'data-[active=true]:bg-item-active',
)
