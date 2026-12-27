import type { ReactNode } from 'react';

interface AdminPageHeaderProps {
    title: string;
    description?: string;
    meta?: ReactNode;
    actions?: ReactNode;
}

export default function AdminPageHeader({ title, description, meta, actions }: AdminPageHeaderProps) {
    return (
        <header className="admin-page-header">
            <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                    <h1 className="admin-page-title">{title}</h1>
                    {meta}
                </div>
                {description && <p className="admin-page-description">{description}</p>}
            </div>
            {actions && <div className="admin-page-actions">{actions}</div>}
        </header>
    );
}
