"use client";

import Link from 'next/link';

export default function ControlPanelIndex() {
    return (
        <div className="w-full max-w-4xl bg-[#1f1f1f] rounded-xl shadow-2xl p-12 text-white text-center">
            <div className="flex flex-col items-center justify-center min-h-[300px]">
                <h1 className="text-4xl font-bold mb-4">🎛️ Welcome to the Admin Control Panel</h1>
                <p className="text-gray-400 text-lg mb-8">
                    Select a tool from the sidebar to get started
                </p>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 w-full max-w-2xl">
                    <Link href="/ctrlpanel/adminstatus">
                    <div className="bg-[#2a2a2a] rounded-lg p-6 border border-gray-700 hover:border-purple-500 transition">
                        <div className="text-3xl mb-2">👑</div>
                        <h3 className="text-white font-semibold">Admin Status</h3>
                        <p className="text-gray-400 text-sm">Manage user admin privileges</p>
                    </div>
                    </Link>

                    <Link href="/ctrlpanel/emailsender">
                    <div className="bg-[#2a2a2a] rounded-lg p-6 border border-gray-700 hover:border-purple-500 transition">
                        <div className="text-3xl mb-2">📧</div>
                        <h3 className="text-white font-semibold">Email Broadcast</h3>
                        <p className="text-gray-400 text-sm">Send emails to participants</p>
                    </div>
                    </Link>

                    <Link href="/ctrlpanel/tickets">
                    <div className="bg-[#2a2a2a] rounded-lg p-6 border border-gray-700 hover:border-purple-500 transition">
                        <div className="text-3xl mb-2">🎟️</div>
                        <h3 className="text-white font-semibold">Ticket Check-in</h3>
                        <p className="text-gray-400 text-sm">Scan ticket QR codes and track attendance</p>
                    </div>
                    </Link>

                    {/* <Link href="/ctrlpanel/oprec-applications">
                    <div className="bg-[#2a2a2a] rounded-lg p-6 border border-gray-700 hover:border-purple-500 transition">
                        <div className="text-3xl mb-2">📁</div>
                        <h3 className="text-white font-semibold">Open Recruitment Applications</h3>
                        <p className="text-gray-400 text-sm">View and Modify Open Recruitment Member Applications</p>
                    </div>
                    </Link> */}

                    <Link href="/ctrlpanel/news-dashboard">
                    <div className="bg-[#2a2a2a] rounded-lg p-6 border border-gray-700 hover:border-purple-500 transition">
                        <div className="text-3xl mb-2">📰</div>
                        <h3 className="text-white font-semibold">News</h3>
                        <p className="text-gray-400 text-sm">Write, edit and publish articles for the website</p>
                    </div>
                    </Link>

                    <Link href="/ctrlpanel/events-dashboard">
                    <div className="bg-[#2a2a2a] rounded-lg p-6 border border-gray-700 hover:border-purple-500 transition">
                        <div className="text-3xl mb-2">📸</div>
                        <h3 className="text-white font-semibold">Events</h3>
                        <p className="text-gray-400 text-sm">Photo &amp; video documentation for each event, by year term</p>
                    </div>
                    </Link>
                </div>
            </div>
        </div>
    );
}