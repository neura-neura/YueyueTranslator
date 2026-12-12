//! Visual design tokens matching `surface.css` and `dashboard.css`.

#[derive(Debug, Clone, Copy, PartialEq, Default)]
pub struct Color {
    pub r: f32,
    pub g: f32,
    pub b: f32,
    pub a: f32,
}

impl Color {
    pub const TRANSPARENT: Self = Self::rgba(0, 0, 0, 0.0);
    pub const WHITE: Self = Self::rgb(255, 255, 255);

    pub const fn rgb(r: u8, g: u8, b: u8) -> Self {
        Self {
            r: r as f32 / 255.0,
            g: g as f32 / 255.0,
            b: b as f32 / 255.0,
            a: 1.0,
        }
    }

    pub const fn rgba(r: u8, g: u8, b: u8, a: f32) -> Self {
        Self {
            r: r as f32 / 255.0,
            g: g as f32 / 255.0,
            b: b as f32 / 255.0,
            a,
        }
    }

    pub const fn with_alpha(self, a: f32) -> Self {
        Self { a, ..self }
    }

    pub const fn scale_alpha(self, factor: f32) -> Self {
        Self {
            a: self.a * factor,
            ..self
        }
    }

    /// CSS `color-mix(in srgb, self weight, other)` for straight sRGB colors.
    pub fn mix(self, other: Self, weight: f32) -> Self {
        let w = weight.clamp(0.0, 1.0);
        let inv = 1.0 - w;
        let a = self.a * w + other.a * inv;
        if a <= 1e-6 {
            return Self::TRANSPARENT;
        }
        Self {
            r: (self.r * self.a * w + other.r * other.a * inv) / a,
            g: (self.g * self.a * w + other.g * other.a * inv) / a,
            b: (self.b * self.a * w + other.b * other.a * inv) / a,
            a,
        }
    }

    pub fn premultiplied(self) -> [f32; 4] {
        [self.r * self.a, self.g * self.a, self.b * self.a, self.a]
    }
}

#[derive(Debug, Clone, Copy)]
pub struct Theme {
    pub dark: bool,
    pub vr_shell: Color,
    pub surface: Color,
    pub surface_subtle: Color,
    pub surface_elevated: Color,
    pub text: Color,
    pub text_secondary: Color,
    pub text_quiet: Color,
    pub border: Color,
    pub border_strong: Color,
    pub primary: Color,
    pub primary_hover: Color,
    pub primary_ink: Color,
    pub on_primary: Color,
    pub primary_soft: Color,
    pub primary_softer: Color,
    pub error: Color,
    pub error_soft: Color,
    pub error_border: Color,
    pub warning: Color,
    pub warning_soft: Color,
    pub warning_border: Color,
}

impl Theme {
    pub const LIGHT: Self = Self {
        dark: false,
        vr_shell: Color::rgb(0xf8, 0xf5, 0xfc),
        surface: Color::rgb(0xff, 0xff, 0xff),
        surface_subtle: Color::rgb(0xf0, 0xeb, 0xf7),
        surface_elevated: Color::rgb(0xfb, 0xf8, 0xfe),
        text: Color::rgb(0x28, 0x22, 0x39),
        text_secondary: Color::rgb(0x62, 0x59, 0x71),
        text_quiet: Color::rgb(0x94, 0x89, 0xa1),
        border: Color::rgb(0xe3, 0xdd, 0xec),
        border_strong: Color::rgb(0xd6, 0xcc, 0xe2),
        primary: Color::rgb(0xc6, 0xa6, 0xf6),
        primary_hover: Color::rgb(0xb8, 0x8f, 0xea),
        primary_ink: Color::rgb(0x65, 0x3c, 0x92),
        on_primary: Color::rgb(0x36, 0x21, 0x4f),
        primary_soft: Color::rgb(0xee, 0xe1, 0xfc),
        primary_softer: Color::rgb(0xf8, 0xf0, 0xff),
        error: Color::rgb(0xc9, 0x44, 0x44),
        error_soft: Color::rgb(0xfd, 0xf0, 0xee),
        error_border: Color::rgb(0xe8, 0xc9, 0xc5),
        warning: Color::rgb(0x9a, 0x64, 0x18),
        warning_soft: Color::rgb(0xff, 0xf7, 0xe8),
        warning_border: Color::rgb(0xef, 0xd6, 0xa8),
    };

    pub const DARK: Self = Self {
        dark: true,
        vr_shell: Color::rgb(0x26, 0x21, 0x32),
        surface: Color::rgb(0x30, 0x28, 0x3d),
        surface_subtle: Color::rgb(0x2f, 0x27, 0x3d),
        surface_elevated: Color::rgb(0x41, 0x36, 0x4f),
        text: Color::rgb(0xe9, 0xe1, 0xee),
        text_secondary: Color::rgb(0xbd, 0xb0, 0xc8),
        text_quiet: Color::rgb(0xa1, 0x93, 0xaf),
        border: Color::rgb(0x3c, 0x32, 0x49),
        border_strong: Color::rgb(0x51, 0x42, 0x5e),
        primary: Color::rgb(0xac, 0x81, 0xe2),
        primary_hover: Color::rgb(0x9a, 0x6b, 0xd6),
        primary_ink: Color::rgb(0xd1, 0xb6, 0xfb),
        on_primary: Color::rgb(0x1e, 0x0f, 0x30),
        primary_soft: Color::rgba(198, 166, 246, 0.16),
        primary_softer: Color::rgba(198, 166, 246, 0.09),
        error: Color::rgb(0xe0, 0x7b, 0x80),
        error_soft: Color::rgba(208, 114, 119, 0.14),
        error_border: Color::rgb(0x5c, 0x32, 0x35),
        warning: Color::rgb(0xde, 0xc1, 0x84),
        warning_soft: Color::rgba(222, 193, 132, 0.12),
        warning_border: Color::rgb(0x5d, 0x4c, 0x2f),
    };

    pub const fn of(dark: bool) -> Self {
        if dark { Self::DARK } else { Self::LIGHT }
    }

    pub fn panel_bg(&self, opacity: f32) -> Color {
        self.surface.with_alpha(opacity.clamp(0.0, 1.0))
    }
}
