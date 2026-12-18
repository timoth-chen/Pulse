import { Switch as Primitive } from "@base-ui/react/switch";

export function Switch(props: Primitive.Root.Props) {
  return (
    <Primitive.Root
      {...props}
      className="tw:group tw:inline-flex tw:h-11! tw:min-h-11! tw:w-12! tw:shrink-0 tw:cursor-pointer tw:items-center tw:justify-center tw:rounded-full! tw:border-0! tw:bg-transparent! tw:p-0! tw:focus-visible:outline-2 tw:focus-visible:outline-ring tw:data-disabled:opacity-50"
    >
      <span className="tw:flex tw:h-6 tw:w-11 tw:items-center tw:rounded-full tw:border tw:border-control tw:bg-quiet tw:p-px tw:transition-colors tw:group-data-checked:border-primary tw:group-data-checked:bg-primary">
        <Primitive.Thumb className="tw:block tw:size-5 tw:rounded-full tw:bg-ink tw:shadow-sm tw:transition-transform tw:data-checked:translate-x-5 tw:data-checked:bg-primary-foreground" />
      </span>
    </Primitive.Root>
  );
}
