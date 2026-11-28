import { ArrowUp, ArrowUpLeft, ArrowUpRight, CornerUpLeft, CornerUpRight, Flag, MapPin, Navigation, RotateCw, Undo2 } from 'lucide-react'
import type { RouteStep } from '../lib/geo'

export function StepIcon({ step, size = 16, className }: { step: Pick<RouteStep, 'type' | 'modifier'>; size?: number; className?: string }) {
  const p = { size, strokeWidth: 2.3, className }
  if (step.type === 'arrive') return <Flag {...p} />
  if (step.type === 'stop') return <MapPin {...p} />
  if (step.type === 'depart') return <Navigation {...p} />
  if (step.type === 'roundabout' || step.type === 'rotary') return <RotateCw {...p} />
  switch (step.modifier) {
    case 'left':
    case 'sharp left':
      return <CornerUpLeft {...p} />
    case 'right':
    case 'sharp right':
      return <CornerUpRight {...p} />
    case 'slight left':
      return <ArrowUpLeft {...p} />
    case 'slight right':
      return <ArrowUpRight {...p} />
    case 'uturn':
      return <Undo2 {...p} />
    default:
      return <ArrowUp {...p} />
  }
}
