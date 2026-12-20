import React from 'react';
import {
  Award,
  Briefcase,
  Building2,
  Car,
  CircleDollarSign,
  CircleDot,
  Film,
  GraduationCap,
  HeartPulse,
  Home,
  Laptop,
  Plane,
  Repeat,
  Shield,
  ShoppingBag,
  ShoppingBasket,
  Sparkles,
  Target,
  TrendingUp,
  Utensils,
  Zap,
} from 'lucide-react-native';

export interface CategoryIconProps {
  name: string;
  size?: number;
  color?: string;
}

export function CategoryIcon({
  name,
  size = 18,
  color = '#253238',
}: CategoryIconProps) {
  switch (name) {
    case 'Home':
      return <Home size={size} color={color} />;
    case 'ShoppingBasket':
      return <ShoppingBasket size={size} color={color} />;
    case 'Car':
      return <Car size={size} color={color} />;
    case 'Zap':
      return <Zap size={size} color={color} />;
    case 'ShoppingBag':
      return <ShoppingBag size={size} color={color} />;
    case 'Film':
      return <Film size={size} color={color} />;
    case 'Repeat':
      return <Repeat size={size} color={color} />;
    case 'HeartPulse':
      return <HeartPulse size={size} color={color} />;
    case 'Utensils':
      return <Utensils size={size} color={color} />;
    case 'Plane':
      return <Plane size={size} color={color} />;
    case 'Briefcase':
      return <Briefcase size={size} color={color} />;
    case 'Laptop':
      return <Laptop size={size} color={color} />;
    case 'Award':
      return <Award size={size} color={color} />;
    case 'TrendingUp':
      return <TrendingUp size={size} color={color} />;
    case 'Building2':
      return <Building2 size={size} color={color} />;
    case 'Sparkles':
      return <Sparkles size={size} color={color} />;
    case 'CircleDollarSign':
      return <CircleDollarSign size={size} color={color} />;
    case 'Shield':
      return <Shield size={size} color={color} />;
    case 'GraduationCap':
      return <GraduationCap size={size} color={color} />;
    case 'Target':
      return <Target size={size} color={color} />;
    default:
      return <CircleDot size={size} color={color} />;
  }
}

export default CategoryIcon;
