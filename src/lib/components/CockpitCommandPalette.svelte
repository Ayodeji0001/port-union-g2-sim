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
  <DialogBackdrop class="bg-slate-950/55 backdrop-blur-md" />
  <DialogContent
    data-testid="command-palette"
    onkeydown={handlePaletteKeydown}
    class={`fixed inset-x-0 top-[10dvh] mx-auto z-50 w-[min(36rem,calc(100%-1.25rem))] max-h-[76dvh] rounded-2xl border shadow-2xl overflow-hidden flex flex-col outline-none ${
      isDark
        ? 'bg-[#151a22]/98 text-slate-100 border-white/12'
        : 'bg-white/98 text-slate-900 border-slate-900/12'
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
      <!-- Search Bar -->
      <div
        class={`flex items-center gap-2.5 px-3.5 py-3 border-b ${
          isDark ? 'border-white/10 bg-white/[0.02]' : 'border-slate-900/8 bg-slate-50/70'
        }`}
      >
        <Search class={`w-4 h-4 shrink-0 ${isDark ? 'text-slate-400' : 'text-slate-500'}`} />
        <CommandInput
          data-testid="command-palette-input"
          aria-label="Search Port Union checkpoints, maneuvers, and controls"
          placeholder="Jump to street, maneuver, route, or cockpit action…"
          class={`flex-1 min-w-0 bg-transparent text-sm font-medium outline-none placeholder:font-normal ${
            isDark
              ? 'text-white placeholder:text-slate-500'
              : 'text-slate-900 placeholder:text-slate-400'
          }`}
        />
        <kbd
          class={`hidden sm:inline-flex items-center px-1.5 py-0.5 rounded-md text-[10px] font-mono-num font-bold border ${
            isDark
              ? 'bg-white/6 border-white/10 text-slate-400'
              : 'bg-white border-slate-900/10 text-slate-500'
          }`}
        >
          ESC
        </kbd>
      </div>

      <!-- Filtered Command List -->
      <CommandList class="flex-1 min-h-0 max-h-[54dvh] overflow-y-auto custom-scroll p-2 space-y-2">
        {#each groups as group (group.id)}
          <CommandGroup class="space-y-0.5">
            <CommandGroupLabel
              class={`px-2.5 pt-1.5 pb-1 text-[10px] font-bold uppercase tracking-[0.08em] ${
                isDark ? 'text-slate-400' : 'text-slate-500'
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
                class={`command-palette-item group flex items-center gap-2.5 px-2.5 py-2 rounded-xl cursor-pointer transition-colors select-none outline-none ${
                  isDark
                    ? 'text-slate-200 data-[highlighted]:bg-blue-500/20 data-[highlighted]:text-white'
                    : 'text-slate-800 data-[highlighted]:bg-blue-600/10 data-[highlighted]:text-slate-950'
                }`}
              >
                <span
                  class={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 transition-colors ${
                    item.active
                      ? 'bg-blue-600 text-white'
                      : isDark
                        ? 'bg-white/6 text-slate-300 group-data-[highlighted]:bg-blue-500/30 group-data-[highlighted]:text-blue-200'
                        : 'bg-slate-900/5 text-slate-600 group-data-[highlighted]:bg-blue-600/15 group-data-[highlighted]:text-blue-700'
                  }`}
                >
                  <Icon class="w-3.5 h-3.5" />
                </span>

                <div class="min-w-0 flex-1">
                  <div class="text-[12.5px] font-semibold leading-snug truncate">
                    <CommandItemText>{item.label}</CommandItemText>
                  </div>
                  {#if item.subtitle}
                    <div
                      class={`text-[11px] leading-snug truncate mt-0.5 ${
                        isDark ? 'text-slate-400' : 'text-slate-500'
                      }`}
                    >
                      {item.subtitle}
                    </div>
                  {/if}
                </div>

                {#if item.badge}
                  <span
                    class={`shrink-0 px-1.5 py-0.5 rounded-md text-[10px] font-mono-num font-bold ${
                      item.active
                        ? 'bg-blue-600 text-white'
                        : isDark
                          ? 'bg-white/8 text-slate-300'
                          : 'bg-slate-900/6 text-slate-600'
                    }`}
                  >
                    {item.badge}
                  </span>
                {/if}

                {#if item.shortcut}
                  <CommandShortcut
                    shortcut={item.shortcut}
                    class={`shrink-0 px-1.5 py-0.5 rounded-md text-[10px] font-mono-num font-bold border ${
                      isDark
                        ? 'bg-white/6 border-white/10 text-slate-300'
                        : 'bg-slate-100 border-slate-900/10 text-slate-600'
                    }`}
                  />
                {/if}
              </CommandItem>
            {/each}
          </CommandGroup>
        {/each}

        <CommandEmpty
          class={`py-10 px-4 text-center text-xs ${isDark ? 'text-slate-400' : 'text-slate-500'}`}
        >
          No Port Union checkpoints, maneuvers, or cockpit actions match "{query}".
        </CommandEmpty>
      </CommandList>

      <!-- Subtle Keyboard Footer -->
      <div
        class={`flex items-center justify-between px-3.5 py-2 border-t text-[10.5px] ${
          isDark
            ? 'border-white/10 bg-white/[0.02] text-slate-400'
            : 'border-slate-900/8 bg-slate-50/80 text-slate-500'
        }`}
      >
        <div class="flex items-center gap-3">
          <span><strong class="font-semibold">↑↓</strong> Navigate</span>
          <span><strong class="font-semibold">↵</strong> Execute</span>
          <span><strong class="font-semibold">Esc</strong> Close</span>
        </div>
        <span class="font-mono-num opacity-80">Port Union G2 Cockpit</span>
      </div>
    </Command>
  </DialogContent>
</Dialog>
