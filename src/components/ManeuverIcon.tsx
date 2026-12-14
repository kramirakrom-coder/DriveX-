import {
  ArrowUp,
  CornerUpLeft,
  CornerUpRight,
  Flag,
  GitFork,
  Navigation,
  RotateCcw,
  TrendingUp,
} from 'lucide-react';

interface ManeuverIconProps {
  type: string;
  modifier?: string;
  className?: string;
}

export function ManeuverIcon({
  type,
  modifier = '',
  className = 'w-5 h-5',
}: ManeuverIconProps) {
  if (type === 'arrive') {
    return <Flag className={className} />;
  }
  if (type === 'depart') {
    return <Navigation className={className} />;
  }
  if (type === 'roundabout' || type === 'rotary' || type === 'exit roundabout' || type === 'exit rotary') {
    return <RotateCcw className={className} />;
  }
  if (type === 'fork') {
    return <GitFork className={className} />;
  }

  const mod = modifier.toLowerCase();
  if (mod.includes('uturn')) {
    return <RotateCcw className={className} />;
  }
  if (mod.includes('slight right')) {
    return <TrendingUp className={className} />;
  }
  if (mod.includes('slight left')) {
    return <TrendingUp className={`${className} -scale-x-100`} />;
  }
  if (mod.includes('right')) {
    return <CornerUpRight className={className} />;
  }
  if (mod.includes('left')) {
    return <CornerUpLeft className={className} />;
  }
  return <ArrowUp className={className} />;
}
