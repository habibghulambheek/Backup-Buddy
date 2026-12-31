import React from 'react';
import { ShieldCheck } from 'lucide-react';

export const BrandIcon: React.FC<{ size?: number; className?: string }> = ({ size = 28, className = '' }) => (
  <div
    style={{ width: size, height: size }}
    className={`relative flex items-center justify-center rounded-xl bg-gradient-to-br from-emerald-500 to-teal-700 text-white shadow-sm shrink-0 ${className}`}
  >
    <ShieldCheck style={{ width: size * 0.62, height: size * 0.62 }} strokeWidth={2.2} />
  </div>
);
