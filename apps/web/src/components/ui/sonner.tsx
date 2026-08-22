import {
    AlertOctagon,
    AlertTriangle,
    CheckCircle,
    Info,
    Loader2,
} from "lucide-react"
import { Toaster as Sonner, type ToasterProps } from "sonner"
import { useTheme } from "../../contexts/ThemeContext"
import { cn } from "../../utils/cn"

const toastIcons = {
    success: <CheckCircle className="size-5 text-success" strokeWidth={2} aria-hidden />,
    info: <Info className="size-5 text-info" strokeWidth={2} aria-hidden />,
    warning: <AlertTriangle className="size-5 text-warning" strokeWidth={2} aria-hidden />,
    error: <AlertOctagon className="size-5 text-error" strokeWidth={2} aria-hidden />,
    loading: <Loader2 className="size-5 animate-spin text-textSecondary" strokeWidth={2} aria-hidden />,
} satisfies ToasterProps["icons"]

const Toaster = ({ ...props }: ToasterProps) => {
    const { mode, forceLight } = useTheme()
    const toastTheme = forceLight ? "light" : mode

    return (
        <Sonner
            theme={toastTheme}
            position="bottom-right"
            expand={false}
            visibleToasts={3}
            gap={12}
            offset={{ bottom: "1.25rem", right: "1.25rem" }}
            mobileOffset={{ bottom: "1rem", right: "1rem" }}
            icons={toastIcons}
            className={cn("toaster group")}
            style={
                {
                    "--normal-bg": "var(--color-surface)",
                    "--normal-text": "var(--color-text)",
                    "--normal-border": "var(--border)",
                    "--border-radius": "1rem",
                } as React.CSSProperties
            }
            toastOptions={{
                closeButton: false,
                duration: 4000,
                classNames: {
                    toast: cn(
                        "group toast items-center gap-3 py-4 px-5 w-[min(356px,calc(100vw-2rem))]",
                        "group-[.toaster]:bg-surface group-[.toaster]:text-text group-[.toaster]:border-border",
                        "group-[.toaster]:rounded-2xl group-[.toaster]:border",
                        "group-[.toaster]:shadow-[0_12px_32px_-12px_oklch(0%_0_0/0.14),0_2px_8px_-2px_oklch(0%_0_0/0.06)]",
                        "dark:group-[.toaster]:shadow-[0_16px_40px_-14px_oklch(0%_0_0/0.55),0_4px_10px_-4px_oklch(0%_0_0/0.35)]",
                    ),
                    title: "group-[.toast]:font-semibold group-[.toast]:text-sm group-[.toast]:leading-snug group-[.toast]:text-text",
                    description: "group-[.toast]:text-sm group-[.toast]:leading-relaxed group-[.toast]:text-textSecondary",
                    icon: "group-[.toast]:self-center group-[.toast]:shrink-0",
                    content: "group-[.toast]:gap-1",
                    actionButton: cn(
                        "group-[.toast]:!ml-auto group-[.toast]:!h-auto group-[.toast]:!px-2 group-[.toast]:!py-1",
                        "group-[.toast]:!bg-transparent group-[.toast]:!text-primary group-[.toast]:!font-medium",
                        "group-[.toast]:!text-sm group-[.toast]:!shadow-none group-[.toast]:hover:!underline",
                    ),
                    cancelButton: "hidden",
                    closeButton: "hidden",
                },
            }}
            {...props}
        />
    )
}

export { Toaster }
