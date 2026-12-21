import {
  BarChart3,
  ClipboardList,
  MessageSquareText,
  QrCode,
  Settings,
  TriangleAlert,
  Users,
} from "lucide-react";

export const panelNavigation = [
  {
    title: "Dashboard",
    href: "/dashboard",
    icon: BarChart3,
  },
  {
    title: "Pesquisas",
    href: "/pesquisas",
    icon: ClipboardList,
  },
  {
    title: "Respostas",
    href: "/respostas",
    icon: MessageSquareText,
  },
  {
    title: "Alertas",
    href: "/alertas",
    icon: TriangleAlert,
  },
  {
    title: "Campanhas",
    href: "/campanhas",
    icon: QrCode,
  },
  {
    title: "Clientes",
    href: "/clientes",
    icon: Users,
  },
  {
    title: "Configurações",
    href: "/configuracoes",
    icon: Settings,
  },
] as const;
