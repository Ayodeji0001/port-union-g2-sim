<script lang="ts">
  import {
    Command,
    CommandEmpty,
    CommandGroup,
    CommandGroupLabel,
    CommandInput,
    CommandItem,
    CommandItemText,
    CommandList,
    CommandShortcut,
  } from '@ui-sdk/svelte/command'
  import {
    Dialog,
    DialogBackdrop,
    DialogContent,
    DialogDescription,
    DialogTitle,
  } from '@ui-sdk/svelte/dialog'
  import {
    Camera,
    Car,
    Columns2,
    Compass,
    Gauge,
    GraduationCap,
    ListChecks,
    MapPin,
    Play,
    RotateCcw,
    Route,
    Search,
    Signpost,
    SunMoon,
    Volume2,
  } from 'lucide-svelte'
  import {
    type CockpitCommandGroup,
    type CockpitCommandIcon,
    type CockpitCommandItem,
    resolveCockpitCommand,
  } from '$lib/domain/commands'
  import type { MapTheme } from '$lib/domain/schema'

  interface Props {
    open: boolean
    mapTheme: MapTheme
    groups: readonly CockpitCommandGroup[]
    onClose: () => void
    onExecute: (item: CockpitCommandItem) => void
  }

  let { open, mapTheme, groups, onClose, onExecute }: Props = $props()

  const isDark = $derived(mapTheme === 'night')
  let query = $state('')

  $effect(() => {
    if (!open) {
      query = ''
    }
  })

  function handleAction(commandId: string) {
    const resolved = resolveCockpitCommand(groups, commandId)
    if (!resolved) return
    onClose()
    onExecute(resolved)
  }

  function handlePaletteKeydown(event: KeyboardEvent) {
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
      event.preventDefault()
      onClose()
    }
  }

  function iconFor(kind: CockpitCommandIcon) {
    switch (kind) {
      case 'checkpoint':
        return MapPin
      case 'maneuver':
        return Compass
      case 'route':
        return Route
      case 'play':
        return Play
      case 'restart':
        return RotateCcw
      case 'speed':
        return Gauge
      case 'layout':
        return Columns2
      case 'theme':
        return SunMoon
      case 'vehicle':
        return Car
      case 'camera':
        return Camera
      case 'quiz':
        return GraduationCap
      case 'voice':
        return Volume2
      case 'road':
        return Signpost
      case 'drawer':
        return ListChecks
    }
  }
</script>

<Dialog
  {open}
  onOpenChange={(next) => {
    if (!next) onClose()
  }}
>
  <DialogBackdrop class="bg-black/45 backdrop-blur-md" />
  <DialogContent
    data-testid="command-palette"
    onkeydown={handlePaletteKeydown}
    class={`fixed inset-x-0 top-[10dvh] mx-auto z-50 w-[min(34rem,calc(100%-1.5rem))] max-h-[76dvh] rounded-2xl border shadow-2xl overflow-hidden flex flex-col outline-none backdrop-blur-2xl ${
      isDark
        ? 'bg-[#111113]/96 text-white border-white/[0.09]'
        : 'bg-white/96 text-neutral-950 border-black/[0.08]'
    }`}
  >
    <DialogTitle class="sr-only">Cockpit Command Palette</DialogTitle>
    <DialogDescription class="sr-only">
      Search Port Union G2 checkpoints, maneuver studios, routes, and cockpit controls.
    </DialogDescription>

    <Command
      bind:query
      filter="fuzzy"
      autoHighlight={true}
      loop={true}
      onAction={handleAction}
      class="flex flex-col min-h-0 flex-1"
    >
      <!-- Minimal Search Field -->
      <div
        class={`flex items-center gap-2.5 px-4 py-3.5 border-b ${
          isDark ? 'border-white/[0.07]' : 'border-black/[0.06]'
        }`}
      >
        <Search class={`w-4 h-4 shrink-0 stroke-[1.75] ${isDark ? 'text-white/40' : 'text-neutral-400'}`} />
        <CommandInput
          data-testid="command-palette-input"
          aria-label="Search Port Union checkpoints, maneuvers, and controls"
          placeholder="Search street, maneuver, route, or action…"
          class={`flex-1 min-w-0 bg-transparent text-[14px] font-normal outline-none ${
            isDark
              ? 'text-white placeholder:text-white/35'
              : 'text-neutral-950 placeholder:text-neutral-400'
          }`}
        />
        <kbd
          class={`hidden sm:inline-flex items-center px-1.5 py-0.5 rounded-md text-[10.5px] font-mono-num border ${
            isDark
              ? 'bg-white/[0.05] border-white/[0.08] text-white/45'
              : 'bg-black/[0.03] border-black/[0.07] text-neutral-400'
          }`}
        >
          Esc
        </kbd>
      </div>

      <!-- Filtered Command List -->
      <CommandList class="flex-1 min-h-0 max-h-[54dvh] overflow-y-auto custom-scroll p-2 space-y-2.5">
        {#each groups as group (group.id)}
          <CommandGroup class="space-y-0.5">
            <CommandGroupLabel
              class={`px-2.5 pt-1.5 pb-1 text-[11px] font-medium tracking-tight ${
                isDark ? 'text-white/40' : 'text-neutral-400'
              }`}
            >
              {group.label}
            </CommandGroupLabel>

            {#each group.items as item (item.id)}
              {@const Icon = iconFor(item.icon)}
              <CommandItem
                value={item.id}
                label={item.label}
                keywords={[...item.keywords, ...(item.subtitle ? [item.subtitle] : [])]}
                data-testid={`command-item-${item.id}`}
                class={`command-palette-item group flex items-center gap-3 px-2.5 py-2 rounded-xl cursor-pointer transition-colors select-none outline-none ${
                  isDark
                    ? 'text-white/85 data-[highlighted]:bg-white/[0.08] data-[highlighted]:text-white'
                    : 'text-neutral-800 data-[highlighted]:bg-black/[0.05] data-[highlighted]:text-neutral-950'
                }`}
              >
                <span
                  class={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 transition-colors ${
                    item.active
                      ? isDark
                        ? 'bg-white text-neutral-950'
                        : 'bg-neutral-950 text-white'
                      : isDark
                        ? 'bg-white/[0.05] text-white/60 group-data-[highlighted]:text-white'
                        : 'bg-black/[0.04] text-neutral-500 group-data-[highlighted]:text-neutral-950'
                  }`}
                >
                  <Icon class="w-3.5 h-3.5 stroke-[1.75]" />
                </span>

                <div class="min-w-0 flex-1">
                  <div class="text-[13px] font-medium tracking-[-0.01em] leading-snug truncate">
                    <CommandItemText>{item.label}</CommandItemText>
                  </div>
                  {#if item.subtitle}
                    <div
                      class={`text-[11.5px] font-normal leading-snug truncate mt-0.5 ${
                        isDark ? 'text-white/45' : 'text-neutral-500'
                      }`}
                    >
                      {item.subtitle}
                    </div>
                  {/if}
                </div>

                {#if item.badge}
                  <span
                    class={`shrink-0 px-1.5 py-0.5 rounded-md text-[11px] font-mono-num ${
                      item.active
                        ? isDark
                          ? 'bg-white text-neutral-950 font-medium'
                          : 'bg-neutral-950 text-white font-medium'
                        : isDark
                          ? 'text-white/45'
                          : 'text-neutral-500'
                    }`}
                  >
                    {item.badge}
                  </span>
                {/if}

                {#if item.shortcut}
                  <CommandShortcut
                    shortcut={item.shortcut}
                    class={`shrink-0 px-1.5 py-0.5 rounded-md text-[10.5px] font-mono-num border ${
                      isDark
                        ? 'bg-white/[0.05] border-white/[0.08] text-white/55'
                        : 'bg-black/[0.03] border-black/[0.07] text-neutral-500'
                    }`}
                  />
                {/if}
              </CommandItem>
            {/each}
          </CommandGroup>
        {/each}

        <CommandEmpty
          class={`py-10 px-4 text-center text-[13px] ${isDark ? 'text-white/45' : 'text-neutral-400'}`}
        >
          No matches for "{query}".
        </CommandEmpty>
      </CommandList>

      <!-- Quiet Footer -->
      <div
        class={`flex items-center justify-between px-4 py-2 border-t text-[11px] ${
          isDark
            ? 'border-white/[0.07] text-white/40'
            : 'border-black/[0.06] text-neutral-400'
        }`}
      >
        <div class="flex items-center gap-3">
          <span>↑↓ Navigate</span>
          <span>↵ Select</span>
          <span>Esc Close</span>
        </div>
        <span>Port Union G2</span>
      </div>
    </Command>
  </DialogContent>
</Dialog>
