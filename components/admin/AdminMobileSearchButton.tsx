'use client';

import { Search } from 'lucide-react';
import { nativeFeedback } from '@/lib/native/experience';

export const ADMIN_OPEN_SEARCH_EVENT = 'hrm:admin-open-search';

export default function AdminMobileSearchButton() {
    return (
        <button
            type="button"
            className="admin-icon-button"
            aria-label="Quick jump to a page"
            aria-haspopup="dialog"
            data-native-feedback="explicit"
            onClick={() => {
                nativeFeedback('selection');
                window.dispatchEvent(new Event(ADMIN_OPEN_SEARCH_EVENT));
            }}
        >
            <Search size={19} strokeWidth={1.6} aria-hidden="true" />
        </button>
    );
}
