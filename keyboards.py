"""
keyboards.py — фабрики инлайн-клавиатур для навигации по меню бота.

Используется CallbackData-фабрика aiogram 3.x, что даёт типобезопасный
парсинг колбэков в хендлерах вместо ручного разбора строк.
"""

from aiogram.filters.callback_data import CallbackData
from aiogram.types import InlineKeyboardMarkup
from aiogram.utils.keyboard import InlineKeyboardBuilder

from lexicon import CATEGORIES


class CategoryCallback(CallbackData, prefix="cat"):
    """Нажатие на категорию в главном меню."""

    category_id: str


class RoleCallback(CallbackData, prefix="role"):
    """Нажатие на конкретную роль внутри категории."""

    category_id: str
    role_id: str


class NavigateCallback(CallbackData, prefix="nav"):
    """Служебная навигация: главное меню, сброс контекста."""

    action: str  # "main_menu" | "reset_context"


def main_menu_kb() -> InlineKeyboardMarkup:
    """Главное меню: 4 категории, по одной кнопке в ряд."""
    builder = InlineKeyboardBuilder()
    for category_id, category in CATEGORIES.items():
        builder.button(
            text=category["title"],
            callback_data=CategoryCallback(category_id=category_id),
        )
    builder.adjust(1)
    return builder.as_markup()


def category_menu_kb(category_id: str) -> InlineKeyboardMarkup:
    """Подменю категории: список ролей + кнопка возврата в главное меню."""
    builder = InlineKeyboardBuilder()
    category = CATEGORIES[category_id]
    for role_id, role in category["roles"].items():
        builder.button(
            text=role["title"],
            callback_data=RoleCallback(category_id=category_id, role_id=role_id),
        )
    builder.button(
        text="⬅️ Назад к категориям",
        callback_data=NavigateCallback(action="main_menu"),
    )
    builder.adjust(1)
    return builder.as_markup()


def in_dialog_kb() -> InlineKeyboardMarkup:
    """Клавиатура под ответами бота в режиме диалога с ролью."""
    builder = InlineKeyboardBuilder()
    builder.button(
        text="🔄 Сбросить контекст",
        callback_data=NavigateCallback(action="reset_context"),
    )
    builder.button(
        text="🏠 Главное меню",
        callback_data=NavigateCallback(action="main_menu"),
    )
    builder.adjust(2)
    return builder.as_markup()
